import { CountLimiter } from "@/lib/auth/rate-limit";
import { sessionFromRequest, type SessionInfo } from "@/lib/auth/session";
import { fromB64u } from "@/lib/crypto/encoding";
import { getPrisma, withUser } from "@/lib/db";
import { TEST_PAYLOAD } from "@/lib/push/payload";
import { getSender, isAllowedPushEndpoint, pushAvailable, vapidPublicKey, type Sender } from "@/lib/push/sender";
import { deviceLabel, errors, json, logEvent, originOk, readJson } from "./http";

// Pengingat dan langganan Web Push (PRD 10). Identitas hanya dari cookie sesi; RLS membatasi baris.

export const MAX_SUBSCRIPTIONS = 10;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Tombol "Kirim tes": 5 per menit per pengguna (hemat kuota layanan push, cegah penyalahgunaan). */
export const testLimiter = new CountLimiter({ max: 5, windowMs: 60_000 });

type Deps = { sender?: Sender };

async function guarded(req: Request, fn: (s: SessionInfo) => Promise<Response>): Promise<Response> {
  if (!originOk(req)) return errors.forbidden();
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  try {
    return await fn(s);
  } catch (e) {
    if (/row-level security|42501/i.test(e instanceof Error ? e.message : "")) return errors.conflict();
    logEvent("error", { where: "push", name: e instanceof Error ? e.name : "unknown" });
    return errors.server();
  }
}

function validTz(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** GET /api/reminder -> pengaturan, perangkat terdaftar (tanpa kunci), dan kunci publik VAPID. */
export function getReminder(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const [reminder, subs, user] = await Promise.all([
      withUser(s.userId, (tx) => tx.reminder.findUnique({ where: { userId: s.userId } })),
      withUser(s.userId, (tx) => tx.pushSubscription.findMany({ select: { id: true, endpoint: true, deviceLabel: true, createdAt: true }, orderBy: { createdAt: "asc" } })),
      getPrisma().user.findUnique({ where: { id: s.userId }, select: { tz: true } }),
    ]);
    return json({
      enabled: reminder?.enabled ?? false,
      timeLocal: reminder?.timeLocal ?? "20:00",
      days: reminder?.days ?? 127,
      tz: user?.tz ?? "Asia/Jakarta",
      vapidPublicKey: vapidPublicKey(),
      subscriptions: subs.map((x) => ({ id: x.id, endpoint: x.endpoint, deviceLabel: x.deviceLabel, createdAt: x.createdAt.toISOString() })),
    });
  });
}

/** PUT /api/reminder { enabled, timeLocal: "HH:MM", days: 0..127 (bit0=Sen..bit6=Min), tz? } */
export function putReminder(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const b = await readJson(req, 2048);
    if (!b || typeof b.enabled !== "boolean" || typeof b.timeLocal !== "string" || !TIME_RE.test(b.timeLocal) || !Number.isInteger(b.days) || (b.days as number) < 0 || (b.days as number) > 127) {
      return errors.badRequest();
    }
    if (b.enabled && b.days === 0) return json({ error: "Pilih minimal satu hari" }, 400);
    if (b.tz !== undefined && !validTz(b.tz)) return errors.badRequest();
    const { enabled, timeLocal, days } = b as { enabled: boolean; timeLocal: string; days: number };
    if (typeof b.tz === "string") await getPrisma().user.update({ where: { id: s.userId }, data: { tz: b.tz }, select: { id: true } });
    await withUser(s.userId, (tx) =>
      tx.reminder.upsert({
        where: { userId: s.userId },
        create: { userId: s.userId, enabled, timeLocal, days },
        update: { enabled, timeLocal, days },
        select: { userId: true },
      }),
    );
    return json({ enabled, timeLocal, days });
  });
}

/** POST /api/push/subscribe { endpoint, p256dh, auth } (satu per perangkat; idempoten) */
export function subscribe(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const b = await readJson(req, 4096);
    const endpoint = b?.endpoint;
    const p256dh = b?.p256dh;
    const auth = b?.auth;
    if (typeof endpoint !== "string" || !isAllowedPushEndpoint(endpoint)) return json({ error: "Alamat layanan push tidak diizinkan" }, 400);
    if (typeof p256dh !== "string" || fromB64u(p256dh)?.length !== 65 || typeof auth !== "string" || fromB64u(auth)?.length !== 16) return errors.badRequest();
    const label = deviceLabel(req.headers.get("user-agent"));

    const rows = await withUser(s.userId, async (tx) => {
      const existing = await tx.pushSubscription.findUnique({ where: { endpoint }, select: { id: true } });
      if (!existing && (await tx.pushSubscription.count()) >= MAX_SUBSCRIPTIONS) return null;
      // Endpoint milik pengguna lain tak terlihat oleh RLS; basis data menolak (409) tanpa membocorkannya.
      return tx.$queryRaw<{ inserted: boolean }[]>`
        INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
        VALUES (${s.userId}::uuid, ${endpoint}, ${p256dh}, ${auth}, ${label})
        ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, device_label = EXCLUDED.device_label
        RETURNING (xmax = 0) AS inserted`;
    });
    if (rows === null) return json({ error: "Batas jumlah perangkat tercapai" }, 422);
    return json({ ok: true }, rows[0]?.inserted ? 201 : 200);
  });
}

/** DELETE /api/push/subscribe { endpoint }: matikan pengingat di perangkat ini. Bukan milik sendiri = 404. */
export function unsubscribe(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const b = await readJson(req, 4096);
    if (!b || typeof b.endpoint !== "string") return errors.badRequest();
    const endpoint = b.endpoint;
    const r = await withUser(s.userId, (tx) => tx.pushSubscription.deleteMany({ where: { endpoint } }));
    return r.count === 1 ? json({ ok: true }) : errors.notFound();
  });
}

/** POST /api/push/test: kirim notifikasi tes (umum) ke perangkat milik sendiri. */
export function sendTest(req: Request, deps: Deps = {}): Promise<Response> {
  return guarded(req, async (s) => {
    if (!pushAvailable()) return json({ error: "Pengingat belum dikonfigurasi di server" }, 503);
    if (!testLimiter.hit(`t:${s.userId}`)) return json({ error: "Terlalu sering. Coba lagi sebentar lagi." }, 429, { "Retry-After": "60" });
    const subs = await withUser(s.userId, (tx) => tx.pushSubscription.findMany({ select: { id: true, endpoint: true, p256dh: true, auth: true } }));
    if (subs.length === 0) return json({ error: "Belum ada perangkat yang diaktifkan" }, 404);
    const send = deps.sender ?? getSender();
    let sent = 0;
    let removed = 0;
    let failed = 0;
    for (const sub of subs) {
      const { status } = await send({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, TEST_PAYLOAD).catch(() => ({ status: 0 }));
      if (status >= 200 && status < 300) {
        sent++;
        await withUser(s.userId, (tx) => tx.pushSubscription.updateMany({ where: { id: sub.id }, data: { lastOkAt: new Date() } }));
      } else if (status === 404 || status === 410) {
        removed++;
        await withUser(s.userId, (tx) => tx.pushSubscription.deleteMany({ where: { id: sub.id } }));
      } else failed++;
    }
    logEvent("push_test", { sent, removed, failed });
    return json({ sent, removed, failed });
  });
}
