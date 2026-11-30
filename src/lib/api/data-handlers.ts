import { sessionFromRequest, type SessionInfo } from "@/lib/auth/session";
import { MAX_CIPHERTEXT_BYTES, MAX_VAULT_BYTES, NONCE_LEN, TAG_LEN } from "@/lib/crypto/aead";
import { fromB64u, isUuid, toB64u } from "@/lib/crypto/encoding";
import { withUser } from "@/lib/db";
import { errors, json, logEvent, originOk, readJson } from "./http";

export const MAX_ENTRIES_PER_USER = 50_000;
const MAX_RANGE_DAYS = 400;
const MIN_SEALED = NONCE_LEN + TAG_LEN + 1;

/** Semua rute data: identitas HANYA dari cookie; Origin diperiksa untuk metode pengubah data. */
async function guarded(req: Request, fn: (s: SessionInfo) => Promise<Response>): Promise<Response> {
  if (!originOk(req)) return errors.forbidden();
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  try {
    return await fn(s);
  } catch (e) {
    if (isRlsViolation(e)) return errors.conflict();
    logEvent("error", { name: e instanceof Error ? e.name : "unknown" });
    return errors.server();
  }
}

function isRlsViolation(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : "";
  return /row-level security|42501/i.test(msg);
}

function parseDate(s: unknown): string | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  const y = d.getUTCFullYear();
  return y >= 2000 && y <= 2100 ? s : null;
}

function parseSealed(v: unknown, max: number): Buffer | null {
  if (typeof v !== "string") return null;
  const b = fromB64u(v);
  if (!b || b.length < MIN_SEALED || b.length > max) return null;
  return Buffer.from(b);
}

// ---------------- entries ----------------

/** GET /api/entries?from=YYYY-MM-DD&to=YYYY-MM-DD */
export function listEntries(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const url = new URL(req.url);
    const from = parseDate(url.searchParams.get("from"));
    const to = parseDate(url.searchParams.get("to"));
    if (!from || !to || from > to) return errors.badRequest();
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days > MAX_RANGE_DAYS) return errors.badRequest();
    const rows = await withUser(s.userId, (tx) =>
      tx.entry.findMany({
        where: { occurredOn: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
        select: { id: true, occurredOn: true, ciphertext: true, keyVersion: true, updatedAt: true },
        orderBy: [{ occurredOn: "asc" }, { createdAt: "asc" }],
        take: 20_000,
      }),
    );
    return json({
      entries: rows.map((r) => ({
        id: r.id,
        occurredOn: r.occurredOn.toISOString().slice(0, 10),
        ciphertext: toB64u(r.ciphertext),
        keyVersion: r.keyVersion,
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  });
}

/** PUT /api/entries/:id  { occurredOn, ciphertext, keyVersion? }  (id UUID dibuat klien; idempoten) */
export function putEntry(req: Request, id: string): Promise<Response> {
  return guarded(req, async (s) => {
    if (!isUuid(id)) return errors.badRequest();
    const body = await readJson(req, 8192);
    const occurredOn = parseDate(body?.occurredOn);
    const ciphertext = parseSealed(body?.ciphertext, MAX_CIPHERTEXT_BYTES);
    const keyVersion = body?.keyVersion === undefined ? 1 : body.keyVersion;
    if (!body || !occurredOn || !ciphertext) return errors.badRequest();
    if (typeof keyVersion !== "number" || !Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 32767) return errors.badRequest();

    const rows = await withUser(s.userId, async (tx) => {
      const existing = await tx.entry.findUnique({ where: { id }, select: { id: true } });
      if (!existing && (await tx.entry.count()) >= MAX_ENTRIES_PER_USER) return null;
      // Upsert idempoten. Bila id milik pengguna lain, baris itu tak terlihat oleh RLS
      // dan basis data menolak (dipetakan ke 409 tanpa membocorkan keberadaannya).
      return tx.$queryRaw<{ inserted: boolean }[]>`
        INSERT INTO entries (id, user_id, occurred_on, ciphertext, key_version)
        VALUES (${id}::uuid, ${s.userId}::uuid, ${occurredOn}::date, ${ciphertext}, ${keyVersion}::smallint)
        ON CONFLICT (id) DO UPDATE
          SET occurred_on = EXCLUDED.occurred_on, ciphertext = EXCLUDED.ciphertext,
              key_version = EXCLUDED.key_version, updated_at = now()
        RETURNING (xmax = 0) AS inserted`;
    });
    if (rows === null) return json({ error: "Batas jumlah catatan tercapai" }, 422);
    return json({ id, created: rows[0]?.inserted === true }, rows[0]?.inserted ? 201 : 200);
  });
}

/** DELETE /api/entries/:id. Bukan milik sendiri = sama dengan tidak ada (404). */
export function deleteEntry(req: Request, id: string): Promise<Response> {
  return guarded(req, async (s) => {
    if (!isUuid(id)) return errors.badRequest();
    const r = await withUser(s.userId, (tx) => tx.entry.deleteMany({ where: { id } }));
    return r.count === 1 ? json({ ok: true }) : errors.notFound();
  });
}

// ---------------- vault ----------------

/** GET /api/vault -> { blob: base64url | null, version } */
export function getVault(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const v = await withUser(s.userId, (tx) => tx.vault.findUnique({ where: { userId: s.userId }, select: { blob: true, version: true, updatedAt: true } }));
    if (!v) return json({ blob: null, version: 0 });
    return json({ blob: toB64u(v.blob), version: v.version, updatedAt: v.updatedAt.toISOString() });
  });
}

/**
 * PUT /api/vault  { blob, expectedVersion }  (kunci optimistis).
 * expectedVersion harus sama dengan versi tersimpan (0 bila belum ada). Salah = 409 + versi sekarang,
 * supaya klien mengambil ulang dan menggabungkan, bukan menimpa.
 */
export function putVault(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const body = await readJson(req, 100_000);
    const blob = parseSealed(body?.blob, MAX_VAULT_BYTES);
    const expected = body?.expectedVersion;
    if (!body || !blob || typeof expected !== "number" || !Number.isInteger(expected) || expected < 0) return errors.badRequest();

    const newVersion = await withUser(s.userId, async (tx) => {
      if (expected === 0) {
        const r = await tx.$queryRaw<{ version: number }[]>`
          INSERT INTO vault (user_id, blob, version) VALUES (${s.userId}::uuid, ${blob}, 1)
          ON CONFLICT (user_id) DO NOTHING RETURNING version`;
        return r[0]?.version ?? null;
      }
      const r = await tx.$queryRaw<{ version: number }[]>`
        UPDATE vault SET blob = ${blob}, version = version + 1, updated_at = now()
        WHERE user_id = ${s.userId}::uuid AND version = ${expected}::int RETURNING version`;
      return r[0]?.version ?? null;
    });
    if (newVersion !== null) return json({ version: newVersion });

    const cur = await withUser(s.userId, (tx) => tx.vault.findUnique({ where: { userId: s.userId }, select: { blob: true, version: true } }));
    return json({ error: "Versi tidak cocok", version: cur?.version ?? 0, blob: cur ? toB64u(cur.blob) : null }, 409);
  });
}

// ---------------- batas tanggal, hapus data, hapus akun ----------------

/** GET /api/entries/bounds -> { min, max } occurred_on milik sendiri (null bila kosong). Untuk ekspor dan pemindaian. */
export function entryBounds(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    const rows = await withUser(s.userId, (tx) =>
      tx.$queryRaw<{ min: Date | null; max: Date | null }[]>`SELECT min(occurred_on) AS min, max(occurred_on) AS max FROM entries`,
    );
    const r = rows[0];
    return json({ min: r?.min ? new Date(r.min).toISOString().slice(0, 10) : null, max: r?.max ? new Date(r.max).toISOString().slice(0, 10) : null });
  });
}

async function confirmed(req: Request): Promise<boolean> {
  const body = await readJson(req, 1024);
  return body?.confirm === "HAPUS";
}

/** DELETE /api/data { confirm: "HAPUS" }: menghapus SEMUA data milik sendiri (catatan, vault, pengingat, langganan); akun tetap. */
export function deleteAllData(req: Request): Promise<Response> {
  return guarded(req, async (s) => {
    if (!(await confirmed(req))) return errors.badRequest();
    const counts = await withUser(s.userId, async (tx) => {
      const entries = (await tx.entry.deleteMany({})).count;
      const vault = (await tx.vault.deleteMany({})).count;
      await tx.reminder.deleteMany({});
      await tx.pushSubscription.deleteMany({});
      return { entries, vault };
    });
    logEvent("data_deleted");
    return json({ ok: true, ...counts });
  });
}
