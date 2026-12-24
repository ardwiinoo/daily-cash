import { createHash } from "node:crypto";
import { withUser } from "@/lib/db";
import { ALL_DAYS, DEFAULT_TIME, MAX_DEVICES, TESTS_PER_HOUR, allowedEndpoint, localParts, minutesOf, validAuth, validDays, validP256dh, validTime, validZone } from "@/lib/domain/reminders";
import { isRecord, readJson } from "@/lib/server/body";
import { errorResponse, noContent, ok } from "@/lib/server/errors";
import { reminderPayload, realSender, vapidFromEnv, type Sender, type Vapid } from "@/lib/server/push";
import { authenticate, unauthorized, type Deps } from "./common";

const vapidOf = (deps: Deps): Vapid | null => (deps.vapid === undefined ? vapidFromEnv() : deps.vapid);
const senderOf = (deps: Deps, vapid: Vapid): Sender => deps.sender ?? realSender(vapid);
const fingerprint = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

/** Settings, whether push is configured (with the public key only), and this user's devices (by fingerprint, never the endpoint). */
export async function getReminders(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const vapid = vapidOf(deps);
  return withUser(
    a.userId,
    async (q) => {
      const r = (await q.query("select enabled, time_local, days from reminders")).rows[0];
      const tz = (await q.query("select tz from users")).rows[0]?.tz ?? "Asia/Jakarta";
      const devices = (await q.query("select id, endpoint, device_label, created_at, last_ok_at from push_subscriptions order by created_at")).rows;
      return ok({
        enabled: r?.enabled ?? false,
        time: r?.time_local ?? DEFAULT_TIME,
        days: r?.days ?? ALL_DAYS,
        tz,
        configured: vapid !== null,
        public_key: vapid?.publicKey ?? null,
        max_devices: MAX_DEVICES,
        devices: devices.map((d) => ({ id: d.id, key: fingerprint(d.endpoint), device_label: d.device_label, created_at: d.created_at, last_ok_at: d.last_ok_at })),
      });
    },
    deps.pool,
  );
}

export async function putReminders(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  if (!isRecord(v) || typeof v.enabled !== "boolean" || !validTime(v.time) || !validDays(v.days) || !validZone(v.tz)) return errorResponse(400, "bad_request");
  const now = deps.now();
  const l = localParts(now, v.tz);
  // Turning it on after today's time has passed means the first reminder is tomorrow, not a minute from now.
  const lastSent = l.minutes >= minutesOf(v.time) ? l.date : null;
  await withUser(
    a.userId,
    async (q) => {
      await q.query("update users set tz = $2 where id = $1", [a.userId, v.tz]);
      await q.query(
        `insert into reminders (user_id, enabled, time_local, days, last_sent_on) values ($1, $2, $3, $4, $5)
         on conflict (user_id) do update set enabled = $2, time_local = $3, days = $4,
           last_sent_on = case when reminders.enabled and reminders.time_local = $3 then reminders.last_sent_on else $5 end`,
        [a.userId, v.enabled, v.time, v.days, lastSent],
      );
    },
    deps.pool,
  );
  return noContent();
}

export async function subscribePush(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  if (!vapidOf(deps)) return errorResponse(503, "unavailable");
  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  if (!isRecord(v) || !allowedEndpoint(v.endpoint) || !validP256dh(v.p256dh) || !validAuth(v.auth)) return errorResponse(400, "bad_request");
  const label = typeof v.device_label === "string" ? [...v.device_label.trim()].slice(0, 60).join("") : null;
  const endpoint = v.endpoint as string;
  return withUser(
    a.userId,
    async (q) => {
      await q.query("select release_push($1)", [endpoint]); // a re-subscribe, or the same browser used by another account
      const n = Number((await q.query("select count(*) as n from push_subscriptions")).rows[0].n);
      if (n >= MAX_DEVICES) return errorResponse(409, "limit_reached", { max: MAX_DEVICES });
      await q.query("insert into push_subscriptions (user_id, endpoint, p256dh, auth, device_label) values ($1, $2, $3, $4, $5)", [a.userId, endpoint, v.p256dh, v.auth, label || null]);
      return noContent();
    },
    deps.pool,
  );
}

export async function unsubscribePush(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const body = await readJson(req);
  if (!body.ok) return body.res;
  if (!isRecord(body.value) || typeof body.value.endpoint !== "string" || body.value.endpoint.length > 2048) return errorResponse(400, "bad_request");
  const endpoint = body.value.endpoint;
  await withUser(a.userId, (q) => q.query("delete from push_subscriptions where endpoint = $1", [endpoint]), deps.pool);
  return noContent();
}

/** Sends the fixed text to this user's own devices only. */
export async function testPush(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const vapid = vapidOf(deps);
  if (!vapid) return errorResponse(503, "unavailable");
  const hit = deps.limiter.hit("push-test", a.userId, TESTS_PER_HOUR, 60 * 60_000);
  if (!hit.allowed) return errorResponse(429, "rate_limited", {}, { "retry-after": String(hit.retryAfter) });
  const subs = (await withUser(a.userId, (q) => q.query("select id, endpoint, p256dh, auth from push_subscriptions"), deps.pool)).rows;
  if (subs.length === 0) return errorResponse(409, "conflict", { reason: "no_device" });
  const send = senderOf(deps, vapid);
  const payload = reminderPayload();
  let sent = 0;
  let failed = 0;
  for (const s of subs) {
    const status = allowedEndpoint(s.endpoint) ? (await send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload)).status : 410;
    if (status >= 200 && status < 300) {
      sent++;
      await deps.pool.query("select push_ok($1)", [s.id]);
    } else {
      failed++;
      if (status === 404 || status === 410) await deps.pool.query("select drop_push($1)", [s.id]);
    }
  }
  return ok({ sent, failed });
}
