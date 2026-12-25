import { createHash } from "node:crypto";
import { withUser } from "@/lib/db";
import { dummyHash, hashSecret, needsRehash, verifySecret } from "@/lib/server/argon";
import { isRecord, readJson } from "@/lib/server/body";
import { errorResponse, noContent, ok } from "@/lib/server/errors";
import { LIMITS } from "@/lib/server/rate-limit";
import { clearCookie, cleanDeviceLabel, newToken, sessionCookie } from "@/lib/server/session";
import { clientIp } from "./client-ip";
import { authenticate, isUuid, unauthorized, type Deps } from "./common";

const B64URL_32 = /^[A-Za-z0-9_-]{43}$/;
export const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

function tooMany(retryAfter: number): Response {
  return errorResponse(429, "rate_limited", {}, { "retry-after": String(retryAfter) });
}

async function startSession(deps: Deps, userId: string, label: unknown): Promise<{ cookie: string; isOwner: boolean }> {
  const { token, hash } = newToken();
  const isOwner = await withUser(
    userId,
    async (q) => {
      await q.query(
        "insert into sessions (user_id, token_hash, expires_at, device_label) values ($1, $2, now() + interval '30 days', $3)",
        [userId, hash, cleanDeviceLabel(label)],
      );
      await q.query("update users set last_seen_at = now() where id = $1", [userId]);
      const r = await q.query<{ is_owner: boolean }>("select is_owner from users where id = $1", [userId]);
      return r.rows[0]?.is_owner === true;
    },
    deps.pool,
  );
  return { cookie: sessionCookie(token), isOwner };
}

/**
 * Advisory pre-check for the sign-up screen: could this invite be used right now? It changes nothing.
 * Every failure looks the same, so the answer reveals nothing beyond "usable or not".
 */
export async function inviteCheck(req: Request, deps: Deps): Promise<Response> {
  const ip = clientIp(req) ?? "unknown";
  const hit = deps.limiter.hit("invite-check-ip", ip, LIMITS.inviteCheckIp.max, LIMITS.inviteCheckIp.windowMs);
  if (!hit.allowed) return tooMany(hit.retryAfter);

  const body = await readJson(req);
  if (!body.ok) return errorResponse(400, "signup_failed");
  const v = body.value;
  if (!isRecord(v) || typeof v.invite !== "string" || v.invite.length === 0 || v.invite.length > 200) return errorResponse(400, "signup_failed");
  const r = await deps.pool.query<{ ok: boolean }>("select invite_valid($1) as ok", [sha256hex(v.invite)]);
  return r.rows[0]?.ok === true ? ok({ ok: true }) : errorResponse(400, "signup_failed");
}

export async function register(req: Request, deps: Deps): Promise<Response> {
  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  if (!isRecord(v) || typeof v.invite !== "string" || typeof v.auth_lookup !== "string" || typeof v.auth_secret !== "string")
    return errorResponse(400, "bad_request");
  if (!B64URL_32.test(v.auth_lookup) || !B64URL_32.test(v.auth_secret)) return errorResponse(400, "bad_request");
  const tz = typeof v.tz === "string" && /^[A-Za-z_]+(\/[A-Za-z_+-]+){0,2}$/.test(v.tz) && v.tz.length <= 40 ? v.tz : "Asia/Jakarta";

  // Sign-up has no rate limit of its own: who may sign up is decided by the invites the owner hands out.
  // A cheap invite lookup comes first, so a wrong code never costs an argon2id hash.
  const known = await deps.pool.query<{ ok: boolean }>("select invite_valid($1) as ok", [sha256hex(v.invite)]);
  if (known.rows[0]?.ok !== true) return errorResponse(400, "signup_failed");

  const authHash = await hashSecret(v.auth_secret);
  let userId: string;
  try {
    const r = await deps.pool.query<{ id: string }>("select register_user($1, $2, $3, $4) as id", [
      sha256hex(v.invite),
      v.auth_lookup,
      authHash,
      tz,
    ]);
    userId = r.rows[0].id;
  } catch (e) {
    if ((e as { code?: string }).code === "P0001") return errorResponse(400, "signup_failed");
    throw e;
  }
  const s = await startSession(deps, userId, v.device_label);
  return ok({ user_id: userId, is_owner: s.isOwner }, 201, { "set-cookie": s.cookie });
}

export async function login(req: Request, deps: Deps): Promise<Response> {
  const ip = clientIp(req) ?? "unknown";
  const hit = deps.limiter.hit("login-ip", ip, LIMITS.loginIp.max, LIMITS.loginIp.windowMs);
  if (!hit.allowed) return tooMany(hit.retryAfter);

  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  const fail = () => errorResponse(401, "login_failed");
  if (!isRecord(v) || typeof v.auth_lookup !== "string" || typeof v.auth_secret !== "string") return fail();
  if (!B64URL_32.test(v.auth_lookup) || !B64URL_32.test(v.auth_secret)) return fail();

  const acct = LIMITS.loginAccountFailures;
  const blocked = deps.limiter.blocked("login-acct", v.auth_lookup, acct.max, acct.windowMs);
  if (blocked.blocked) return tooMany(blocked.retryAfter);

  const found = await deps.pool.query<{ id: string; auth_hash: string; disabled: boolean }>("select * from login_lookup($1)", [v.auth_lookup]);
  const row = found.rows[0];
  // An unknown account still pays for one argon2id verification.
  const verified = await verifySecret(v.auth_secret, row ? row.auth_hash : await dummyHash());
  if (!row || row.disabled || !verified) {
    deps.limiter.fail("login-acct", v.auth_lookup, acct.windowMs);
    return fail();
  }
  deps.limiter.reset("login-acct", v.auth_lookup);

  if (needsRehash(row.auth_hash)) {
    const upgraded = await hashSecret(v.auth_secret);
    await withUser(row.id, (q) => q.query("update users set auth_hash = $2 where id = $1", [row.id, upgraded]), deps.pool);
  }
  const s = await startSession(deps, row.id, v.device_label);
  return ok({ user_id: row.id, is_owner: s.isOwner }, 200, { "set-cookie": s.cookie });
}

export async function session(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const r = await withUser(
    a.userId,
    (q) => q.query<{ is_owner: boolean; expires_at: Date }>(
      "select u.is_owner, s.expires_at from users u join sessions s on s.user_id = u.id where s.id = $1",
      [a.sessionId],
    ),
    deps.pool,
  );
  return ok({ user_id: a.userId, is_owner: r.rows[0]?.is_owner === true, expires_at: r.rows[0]?.expires_at });
}

export async function logout(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  await withUser(a.userId, (q) => q.query("delete from sessions where id = $1", [a.sessionId]), deps.pool);
  return noContent({ "set-cookie": clearCookie() });
}

export async function logoutAll(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  await withUser(a.userId, (q) => q.query("delete from sessions where user_id = $1", [a.userId]), deps.pool);
  return noContent({ "set-cookie": clearCookie() });
}

export async function listSessions(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const r = await withUser(
    a.userId,
    (q) => q.query("select id, device_label, created_at, last_used_at from sessions order by last_used_at desc"),
    deps.pool,
  );
  return ok({
    sessions: r.rows.map((s) => ({
      id: s.id,
      device_label: s.device_label ?? "Perangkat",
      created_at: s.created_at,
      last_used_at: s.last_used_at,
      current: s.id === a.sessionId,
    })),
  });
}

export async function revokeSession(req: Request, deps: Deps, id: string): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  if (!isUuid(id)) return errorResponse(404, "not_found");
  const r = await withUser(a.userId, (q) => q.query("delete from sessions where id = $1", [id]), deps.pool);
  if (!r.rowCount) return errorResponse(404, "not_found");
  return noContent(id === a.sessionId ? { "set-cookie": clearCookie() } : {});
}
