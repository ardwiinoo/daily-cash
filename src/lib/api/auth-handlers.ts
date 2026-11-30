import { Prisma } from "@/generated/prisma/client";
import { dummyHash, hashSecret, verifySecret } from "@/lib/auth/password";
import { loginByIp, loginByLookup, registerByIp } from "@/lib/auth/rate-limit";
import { createSession, listSessions, revokeAllSessions, revokeSession, sessionFromRequest } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { fromB64u } from "@/lib/crypto/encoding";
import { getPrisma } from "@/lib/db";
import { clearSessionCookie, clientIp, deviceLabel, errors, json, logEvent, originOk, readJson, sessionCookie } from "./http";

/** Waktu respons minimum untuk login/daftar, agar waktu tidak membocorkan apakah akun ada. */
function minResponseMs() {
  const v = Number(process.env.AUTH_MIN_RESPONSE_MS);
  return Number.isFinite(v) && v >= 0 ? v : 500;
}
async function padTo(startedAt: number) {
  const wait = minResponseMs() - (Date.now() - startedAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

const GENERIC_LOGIN_ERROR = "Frasa tidak cocok";

function parseKey32(v: unknown): Uint8Array | null {
  if (typeof v !== "string" || v.length !== 43) return null;
  const b = fromB64u(v);
  return b && b.length === 32 ? b : null;
}

class InviteInvalid extends Error {}

/** POST /api/auth/register  { invite, authLookup, authSecret }  (PRD 6.3) */
export async function register(req: Request): Promise<Response> {
  const started = Date.now();
  if (!originOk(req)) return errors.forbidden();
  const ip = clientIp(req);
  if (!registerByIp.hit(`r:${ip}`)) {
    logEvent("register_rate_limited");
    await padTo(started);
    return json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429, { "Retry-After": "3600" });
  }
  const body = await readJson(req);
  const lookup = parseKey32(body?.authLookup);
  const secret = parseKey32(body?.authSecret);
  const invite = body?.invite;
  if (!lookup || !secret || typeof invite !== "string" || invite.length < 20 || invite.length > 128) return errors.badRequest();

  try {
    const authHash = await hashSecret(secret);
    const prisma = getPrisma();
    const userId = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { authLookup: Buffer.from(lookup), authHash }, select: { id: true } });
      const claimed = await tx.$queryRaw<{ ok: number }[]>`
        UPDATE invites SET used_by = ${u.id}::uuid, used_at = now()
        WHERE token_hash = ${hashToken(invite)} AND used_at IS NULL AND expires_at > now()
        RETURNING 1 AS ok`;
      if (claimed.length !== 1) throw new InviteInvalid();
      return u.id;
    });
    const { token, maxAgeSec } = await createSession(userId, deviceLabel(req.headers.get("user-agent")));
    logEvent("register_ok");
    await padTo(started);
    return json({ userId }, 201, { "Set-Cookie": sessionCookie(token, maxAgeSec) });
  } catch (e) {
    await padTo(started);
    if (e instanceof InviteInvalid) {
      logEvent("register_invite_invalid");
      return json({ error: "Undangan tidak valid atau sudah kedaluwarsa" }, 403);
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return json({ error: "Frasa ini tidak bisa dipakai. Buat frasa baru." }, 409);
    }
    logEvent("error", { where: "register", name: e instanceof Error ? e.name : "unknown" });
    return errors.server();
  }
}

/** POST /api/auth/login  { authLookup, authSecret }  (PRD 6.4) */
export async function login(req: Request): Promise<Response> {
  const started = Date.now();
  if (!originOk(req)) return errors.forbidden();
  const body = await readJson(req);
  const lookup = parseKey32(body?.authLookup);
  const secret = parseKey32(body?.authSecret);
  if (!lookup || !secret) return errors.badRequest();

  const lookupKey = `l:${body!.authLookup as string}`;
  const ipKey = `i:${clientIp(req)}`;
  const a = loginByLookup.check(lookupKey);
  const b = loginByIp.check(ipKey);
  if (a.blocked || b.blocked) {
    logEvent("login_blocked");
    await padTo(started);
    return json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429, {
      "Retry-After": String(Math.max(a.retryAfterSec, b.retryAfterSec)),
    });
  }

  try {
    const user = await getPrisma().user.findUnique({
      where: { authLookup: Buffer.from(lookup) },
      select: { id: true, authHash: true, disabled: true },
    });
    // Pekerjaan argon2 selalu sama, ada atau tidaknya akun.
    const ok = await verifySecret(secret, user?.authHash ?? (await dummyHash()));
    if (!user || !ok || user.disabled) {
      loginByLookup.fail(lookupKey);
      loginByIp.fail(ipKey);
      logEvent("login_failed");
      await padTo(started);
      return json({ error: GENERIC_LOGIN_ERROR }, 401);
    }
    loginByLookup.reset(lookupKey);
    const { token, maxAgeSec } = await createSession(user.id, deviceLabel(req.headers.get("user-agent")));
    await getPrisma().user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() }, select: { id: true } });
    logEvent("login_ok");
    await padTo(started);
    return json({ userId: user.id }, 200, { "Set-Cookie": sessionCookie(token, maxAgeSec) });
  } catch (e) {
    logEvent("error", { where: "login", name: e instanceof Error ? e.name : "unknown" });
    await padTo(started);
    return errors.server();
  }
}

/** POST /api/auth/logout: keluar dari perangkat ini. */
export async function logout(req: Request): Promise<Response> {
  if (!originOk(req)) return errors.forbidden();
  const s = await sessionFromRequest(req);
  if (s) await revokeSession(s.sessionId);
  logEvent("logout");
  return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
}

/** POST /api/auth/logout-all: keluar dari semua perangkat. */
export async function logoutAll(req: Request): Promise<Response> {
  if (!originOk(req)) return errors.forbidden();
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  const n = await revokeAllSessions(s.userId);
  logEvent("logout_all", { revoked: n });
  return json({ ok: true, revoked: n }, 200, { "Set-Cookie": clearSessionCookie() });
}

/** GET /api/me */
export async function me(req: Request): Promise<Response> {
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  return json({ userId: s.userId });
}

/** GET /api/auth/sessions: perangkat aktif milik pengguna di cookie. */
export async function sessions(req: Request): Promise<Response> {
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  const rows = await listSessions(s.userId);
  return json({
    sessions: rows.map((r) => ({
      id: r.id,
      deviceLabel: r.deviceLabel,
      createdAt: r.createdAt.toISOString(),
      lastUsedAt: r.lastUsedAt.toISOString(),
      current: r.id === s.sessionId,
    })),
  });
}

/** Dipakai halaman /daftar: apakah undangan masih berlaku (tanpa memakainya). */
export async function inviteIsValid(token: string): Promise<boolean> {
  if (typeof token !== "string" || token.length < 20 || token.length > 128) return false;
  const rows = await getPrisma().$queryRaw<{ ok: number }[]>`
    SELECT 1 AS ok FROM invites WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()`;
  return rows.length === 1;
}

/** DELETE /api/account { confirm: "HAPUS" }: menghapus akun beserta semua datanya (cascade) dan sesi. */
export async function deleteAccount(req: Request): Promise<Response> {
  if (!originOk(req)) return errors.forbidden();
  const s = await sessionFromRequest(req);
  if (!s) return errors.unauthorized();
  const body = await readJson(req, 1024);
  if (body?.confirm !== "HAPUS") return errors.badRequest();
  try {
    await getPrisma().user.delete({ where: { id: s.userId }, select: { id: true } });
  } catch (e) {
    logEvent("error", { where: "delete_account", name: e instanceof Error ? e.name : "unknown" });
    return errors.server();
  }
  logEvent("account_deleted");
  return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
}
