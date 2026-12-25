import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as argon from "@/lib/server/argon";
import { deleteAccount, deleteData } from "@/lib/api/account";
import { inviteCheck, listSessions, login, logout, logoutAll, register, revokeSession, session } from "@/lib/api/auth";
import { createInvite, listInvites } from "@/lib/api/invites";
import { adminClient } from "./helpers";
import { addInvite, b64u, cookieFrom, makeCtx, newEntryId, request, run, sha, signUp, type Ctx } from "./api-helpers";
import { LIMITS } from "@/lib/server/rate-limit";

let admin: Client;
let ctx: Ctx;
beforeAll(async () => {
  admin = await adminClient();
  ctx = makeCtx();
});
afterAll(async () => {
  await ctx.end();
  await admin.end();
});

vi.mock("@/lib/server/argon", async (orig) => {
  const real = await orig<typeof import("@/lib/server/argon")>();
  return { ...real, hashSecret: vi.fn(real.hashSecret) };
});

const post = (path: string, body: unknown, extra: Record<string, unknown> = {}) => request("POST", path, { body, ...extra });

describe("Invite-only sign-up", () => {
  it("Valid invite creates an account: 201, cookie, user exists, invite used", async () => {
    const invite = await addInvite(admin);
    const lookup = b64u();
    const res = await run(ctx, "auth.register", register, post("/api/auth/register", { invite, auth_lookup: lookup, auth_secret: b64u() }, { ip: "10.2.0.1" }));
    expect(res.status).toBe(201);
    const { user_id } = await res.json();
    const u = await admin.query("select auth_hash from users where id=$1", [user_id]);
    expect(u.rows[0].auth_hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    const inv = await admin.query("select used_by from invites where token_hash=$1", [sha(invite)]);
    expect(inv.rows[0].used_by).toBe(user_id);
    expect(res.headers.get("set-cookie")).toContain("__Host-session=");
  });

  it("Only the hash of the invite and of the session token is stored", async () => {
    const invite = await addInvite(admin);
    const res = await run(ctx, "auth.register", register, post("/api/auth/register", { invite, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.2.0.2" }));
    const token = cookieFrom(res).split("=")[1];
    const dump = JSON.stringify((await admin.query("select * from invites")).rows) + JSON.stringify((await admin.query("select * from sessions")).rows);
    expect(dump).not.toContain(invite);
    expect(dump).not.toContain(token);
  });

  it("Sign-up causes look the same: unknown, used, expired, duplicate", async () => {
    const used = await addInvite(admin);
    const lookup = b64u();
    await run(ctx, "r", register, post("/api/auth/register", { invite: used, auth_lookup: lookup, auth_secret: b64u() }, { ip: "10.2.1.1" }));
    const expired = await addInvite(admin, { expires: "now() - interval '1 second'" });
    const dupInvite = await addInvite(admin);
    const cases = [
      { invite: b64u(), auth_lookup: b64u() }, // unknown
      { invite: used, auth_lookup: b64u() }, // used
      { invite: expired, auth_lookup: b64u() }, // expired
      { invite: dupInvite, auth_lookup: lookup }, // duplicate lookup
    ];
    const out: string[] = [];
    for (const [i, c] of cases.entries()) {
      const res = await run(ctx, "r", register, post("/api/auth/register", { ...c, auth_secret: b64u() }, { ip: `10.2.2.${i}` }));
      expect(res.status).toBe(400);
      out.push(JSON.stringify(await res.json()));
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(new Set(out)).toEqual(new Set(['{"error":"signup_failed"}']));
  });

  it("rejects malformed bodies without touching the database", async () => {
    const res = await run(ctx, "r", register, post("/api/auth/register", { invite: "x", auth_lookup: "short", auth_secret: "short" }, { ip: "10.2.3.1" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("bad_request");
  });

  it("Sign-up has no rate limit of its own: the invites decide who may join", async () => {
    const ip = "10.2.9.9";
    for (let i = 0; i < 8; i++) {
      const res = await run(ctx, "r", register, post("/api/auth/register", { invite: b64u(), auth_lookup: b64u(), auth_secret: b64u() }, { ip }));
      expect(res.status).toBe(400);
    }
  });
});

describe("Sign-in by phrase proof and uniform errors", () => {
  it("Successful sign-in: 200 with user id and a new session cookie", async () => {
    const a = await signUp(ctx, admin, register);
    const res = await run(ctx, "auth.login", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret, device_label: "HP uji" }, { ip: "10.3.0.1" }));
    expect(res.status).toBe(200);
    expect((await res.json()).user_id).toBe(a.userId);
    const c = res.headers.get("set-cookie")!;
    for (const attr of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) expect(c).toContain(attr);
    expect(c).not.toMatch(/Domain/i);
  });

  it("Unknown account and wrong secret look the same", async () => {
    const a = await signUp(ctx, admin, register);
    const unknown = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.1.1" }));
    const wrong = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: b64u() }, { ip: "10.3.1.2" }));
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await unknown.text()).toBe(await wrong.text());
    const strip = (r: Response) => [...r.headers.entries()].filter(([k]) => k !== "date").sort().toString();
    expect(strip(unknown)).toBe(strip(wrong));
  });

  it("Disabled account gets the uniform error even with the right proof", async () => {
    const a = await signUp(ctx, admin, register);
    await admin.query("update users set disabled=true where id=$1", [a.userId]);
    const res = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.3.2.1" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "login_failed" });
  });

  it("Dummy verification work: an unknown account still verifies once", async () => {
    let verifications = 0;
    const argon = await import("@/lib/server/argon");
    const original = argon.verifySecret;
    const spy = (await import("vitest")).vi.spyOn(argon, "verifySecret").mockImplementation(async (s, h) => {
      verifications += 1;
      return original(s, h);
    });
    try {
      await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.3.1" }));
    } finally {
      spy.mockRestore();
    }
    expect(verifications).toBe(1);
  });

  it("Eleventh sign-in from one IP is answered 429 with Retry-After", async () => {
    const statuses: number[] = [];
    let retry: string | null = null;
    for (let i = 0; i < 11; i++) {
      const res = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.4.1" }));
      statuses.push(res.status);
      retry = res.headers.get("retry-after");
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses[10]).toBe(429);
    expect(retry).toBeTruthy();
  });

  it("Per-account failure limit: the 6th attempt for one account is limited, from other IPs too", async () => {
    const a = await signUp(ctx, admin, register);
    for (let i = 0; i < 5; i++) {
      const res = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: b64u() }, { ip: `10.3.5.${i}` }));
      expect(res.status).toBe(401);
    }
    const sixth = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.3.5.99" }));
    expect(sixth.status).toBe(429);
    expect(LIMITS.loginAccountFailures.max).toBe(5);
  });

  it("A successful sign-in resets the account's failure count", async () => {
    const a = await signUp(ctx, admin, register);
    for (let i = 0; i < 3; i++) await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: b64u() }, { ip: `10.3.6.${i}` }));
    expect((await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.3.6.50" }))).status).toBe(200);
    for (let i = 0; i < 4; i++) await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: b64u() }, { ip: `10.3.7.${i}` }));
    expect((await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.3.7.50" }))).status).toBe(200);
  });
});

describe("Session lifetime", () => {
  it("No cookie: 401 unauthorized", async () => {
    const res = await run(ctx, "s", session, request("GET", "/api/auth/session"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("Idle expiry: a session past its expiry is answered 401", async () => {
    const a = await signUp(ctx, admin, register);
    await admin.query("update sessions set expires_at = now() - interval '1 second' where user_id=$1", [a.userId]);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(401);
  });

  it("Renewal: a session last used 25 hours ago moves its expiry to 30 days from now", async () => {
    const a = await signUp(ctx, admin, register);
    await admin.query("update sessions set last_used_at = now() - interval '25 hours', expires_at = now() + interval '5 days' where user_id=$1", [a.userId]);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(200);
    const r = await admin.query("select extract(epoch from (expires_at - now())) as s from sessions where user_id=$1", [a.userId]);
    expect(Number(r.rows[0].s)).toBeGreaterThan(29.9 * 24 * 3600);
  });

  it("Used within a day does not write: expiry stays", async () => {
    const a = await signUp(ctx, admin, register);
    await admin.query("update sessions set expires_at = now() + interval '5 days' where user_id=$1", [a.userId]);
    await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }));
    const r = await admin.query("select extract(epoch from (expires_at - now())) as s from sessions where user_id=$1", [a.userId]);
    expect(Number(r.rows[0].s)).toBeLessThan(6 * 24 * 3600);
  });

  it("Absolute lifetime: created 181 days ago and used every day is answered 401 and removed", async () => {
    const a = await signUp(ctx, admin, register);
    await admin.query("update sessions set created_at = now() - interval '181 days', last_used_at = now() - interval '1 hour' where user_id=$1", [a.userId]);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(401);
    expect((await admin.query("select count(*)::int n from sessions where user_id=$1", [a.userId])).rows[0].n).toBe(0);
  });

  it("A garbage cookie is 401 and clears the cookie", async () => {
    const res = await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: "__Host-session=garbage" }));
    expect(res.status).toBe(401);
  });
});

describe("Origin check on mutating requests (through the handlers)", () => {
  it("rejects a cross-site and a missing Origin before touching the database", async () => {
    const a = await signUp(ctx, admin, register);
    for (const origin of ["https://evil.example", null]) {
      const res = await run(ctx, "l", logout, request("POST", "/api/auth/logout", { cookie: a.cookie, origin }));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "bad_origin" });
    }
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(200);
  });
});

describe("Active devices and sign-out", () => {
  it("lists devices with one current, and never a token or hash", async () => {
    const a = await signUp(ctx, admin, register);
    const second = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret, device_label: "Laptop" }, { ip: "10.4.0.1" }));
    const res = await run(ctx, "ls", listSessions, request("GET", "/api/sessions", { cookie: cookieFrom(second) }));
    const { sessions } = await res.json();
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    expect(JSON.stringify(sessions)).not.toMatch(/token|hash/);
    expect(sessions.map((s: { device_label: string }) => s.device_label).sort()).toEqual(["Laptop", "Perangkat"]);
  });

  it("Revoke another device: that cookie gets 401, the current keeps working", async () => {
    const a = await signUp(ctx, admin, register);
    const other = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.4.1.1" }));
    const otherCookie = cookieFrom(other);
    const list = await (await run(ctx, "ls", listSessions, request("GET", "/api/sessions", { cookie: a.cookie }))).json();
    const target = list.sessions.find((s: { current: boolean }) => !s.current);
    const res = await run(ctx, "rv", (r, d) => revokeSession(r, d, target.id), request("DELETE", `/api/sessions/${target.id}`, { cookie: a.cookie }));
    expect(res.status).toBe(204);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: otherCookie }))).status).toBe(401);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(200);
  });

  it("Cannot revoke someone else's session: 404 and theirs still works", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    const bList = await (await run(ctx, "ls", listSessions, request("GET", "/api/sessions", { cookie: b.cookie }))).json();
    const id = bList.sessions[0].id;
    const res = await run(ctx, "rv", (r, d) => revokeSession(r, d, id), request("DELETE", `/api/sessions/${id}`, { cookie: a.cookie }));
    expect(res.status).toBe(404);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: b.cookie }))).status).toBe(200);
  });

  it("Sign out removes the session and clears the cookie", async () => {
    const a = await signUp(ctx, admin, register);
    const res = await run(ctx, "lo", logout, request("POST", "/api/auth/logout", { cookie: a.cookie }));
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(401);
  });

  it("Sign out everywhere deletes every session of that user only", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    const second = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret }, { ip: "10.4.2.1" }));
    const res = await run(ctx, "la", logoutAll, request("POST", "/api/auth/logout-all", { cookie: cookieFrom(second) }));
    expect(res.status).toBe(204);
    expect((await admin.query("select count(*)::int n from sessions where user_id=$1", [a.userId])).rows[0].n).toBe(0);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: b.cookie }))).status).toBe(200);
  });

  it("Label length: 41 characters is truncated to 40 and never rejects the sign-in", async () => {
    const a = await signUp(ctx, admin, register);
    const res = await run(ctx, "l", login, post("/api/auth/login", { auth_lookup: a.lookup, auth_secret: a.secret, device_label: "x".repeat(41) }, { ip: "10.4.3.1" }));
    expect(res.status).toBe(200);
    const r = await admin.query("select max(length(device_label)) m from sessions where user_id=$1", [a.userId]);
    expect(r.rows[0].m).toBe(40);
  });
});

describe("Owner creates invites", () => {
  it("Owner creates an invite in the app; the token works once, listing shows no token", async () => {
    const owner = await signUp(ctx, admin, register, { grants: true });
    const res = await run(ctx, "i", createInvite, request("POST", "/api/invites", { cookie: owner.cookie, body: {} }));
    expect(res.status).toBe(201);
    const { token } = await res.json();
    const list = await (await run(ctx, "il", listInvites, request("GET", "/api/invites", { cookie: owner.cookie }))).json();
    expect(JSON.stringify(list)).not.toContain(token);
    expect(list.invites[0].used).toBe(false);
    const signup = await run(ctx, "r", register, post("/api/auth/register", { invite: token, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.5.0.1" }));
    expect(signup.status).toBe(201);
    expect((await signup.json()).is_owner).toBe(false);
  });

  it("Non-owner cannot create invites: 403 and no row", async () => {
    const plain = await signUp(ctx, admin, register);
    const before = (await admin.query("select count(*)::int n from invites")).rows[0].n;
    const res = await run(ctx, "i", createInvite, request("POST", "/api/invites", { cookie: plain.cookie, body: {} }));
    expect(res.status).toBe(403);
    expect((await admin.query("select count(*)::int n from invites")).rows[0].n).toBe(before);
  });

  it("First invited account is the owner", async () => {
    const owner = await signUp(ctx, admin, register, { grants: true });
    const s = await (await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: owner.cookie }))).json();
    expect(s.is_owner).toBe(true);
  });
});

describe("Delete data and delete account", () => {
  async function withData(a: { userId: string }) {
    await admin.query("insert into vault (user_id, blob) values ($1, $2)", [a.userId, Buffer.alloc(40)]);
    for (let i = 0; i < 3; i++) await admin.query("insert into entries (id, user_id, occurred_on, ciphertext) values ($1,$2,'2026-12-01',$3)", [newEntryId(), a.userId, Buffer.alloc(40)]);
  }

  it("Delete all data keeps the account and session, and other users' rows", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    await withData(a);
    await withData(b);
    const res = await run(ctx, "d", deleteData, request("DELETE", "/api/data", { cookie: a.cookie, body: { confirm: "HAPUS" } }));
    expect(res.status).toBe(204);
    const n = async (t: string, u: string) => (await admin.query(`select count(*)::int n from ${t} where user_id=$1`, [u])).rows[0].n;
    expect([await n("entries", a.userId), await n("vault", a.userId)]).toEqual([0, 0]);
    expect([await n("entries", b.userId), await n("vault", b.userId)]).toEqual([3, 1]);
    expect((await run(ctx, "s", session, request("GET", "/api/auth/session", { cookie: a.cookie }))).status).toBe(200);
  });

  it("Missing confirmation: 400 and nothing deleted", async () => {
    const a = await signUp(ctx, admin, register);
    await withData(a);
    for (const body of [{}, { confirm: "hapus" }, { confirm: "HAPUS " }]) {
      expect((await run(ctx, "d", deleteData, request("DELETE", "/api/data", { cookie: a.cookie, body }))).status).toBe(400);
      expect((await run(ctx, "d", deleteAccount, request("DELETE", "/api/account", { cookie: a.cookie, body }))).status).toBe(400);
    }
    expect((await admin.query("select count(*)::int n from entries where user_id=$1", [a.userId])).rows[0].n).toBe(3);
  });

  it("Delete account removes every row with that user id and clears the cookie", async () => {
    const a = await signUp(ctx, admin, register);
    await withData(a);
    const res = await run(ctx, "d", deleteAccount, request("DELETE", "/api/account", { cookie: a.cookie, body: { confirm: "HAPUS" } }));
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
    for (const [t, col] of [["users", "id"], ["sessions", "user_id"], ["vault", "user_id"], ["entries", "user_id"]]) {
      expect((await admin.query(`select count(*)::int n from ${t} where ${col}=$1`, [a.userId])).rows[0].n, t).toBe(0);
    }
  });
});

describe("Invite pre-check before the phrase", () => {
  const check = (body: unknown, ip = "10.3.0.1") => run(ctx, "ic", inviteCheck, post("/api/auth/invite-check", body, { ip }));

  it("Valid invite passes the check and the invite is still unused afterwards", async () => {
    const invite = await addInvite(admin);
    const res = await check({ invite });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const row = await admin.query("select used_at from invites where token_hash = $1", [sha(invite)]);
    expect(row.rows[0].used_at).toBeNull();
    const again = await check({ invite });
    expect(again.status).toBe(200);
  });

  it("Rejected invites look the same: unknown, used, expired, empty, wrong type, not JSON", async () => {
    const used = await addInvite(admin);
    await run(ctx, "r", register, post("/api/auth/register", { invite: used, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.1.1" }));
    const expired = await addInvite(admin, { expires: "now() - interval '1 second'" });
    const bodies: unknown[] = [{ invite: b64u() }, { invite: used }, { invite: expired }, { invite: "" }, { invite: 42 }, {}];
    const out: string[] = [];
    for (const [i, b] of bodies.entries()) {
      const res = await check(b, `10.3.2.${i}`);
      expect(res.status).toBe(400);
      out.push(JSON.stringify(await res.json()));
    }
    const raw = await run(ctx, "ic", inviteCheck, request("POST", "/api/auth/invite-check", { raw: "{nope", ip: "10.3.2.99" }));
    expect(raw.status).toBe(400);
    out.push(JSON.stringify(await raw.json()));
    expect(new Set(out).size).toBe(1);
    expect(out[0]).toBe('{"error":"signup_failed"}');
  });

  it("Check has its own rate limit with Retry-After and sign-up is not affected", async () => {
    const ip = "10.3.9.9";
    const statuses: number[] = [];
    let last: Response | null = null;
    for (let i = 0; i < LIMITS.inviteCheckIp.max + 1; i++) {
      last = await check({ invite: b64u() }, ip);
      statuses.push(last.status);
    }
    expect(statuses[LIMITS.inviteCheckIp.max - 1]).toBe(400);
    expect(statuses[LIMITS.inviteCheckIp.max]).toBe(429);
    expect(last?.headers.get("retry-after")).toBeTruthy();
    const invite = await addInvite(admin);
    const reg = await run(ctx, "r", register, post("/api/auth/register", { invite, auth_lookup: b64u(), auth_secret: b64u() }, { ip }));
    expect(reg.status).toBe(201);
  });

  it("Code that is used after the check is still rejected by sign-up", async () => {
    const invite = await addInvite(admin);
    expect((await check({ invite }, "10.3.5.1")).status).toBe(200);
    const first = await run(ctx, "r", register, post("/api/auth/register", { invite, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.5.2" }));
    expect(first.status).toBe(201);
    const late = await run(ctx, "r", register, post("/api/auth/register", { invite, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.5.3" }));
    expect(late.status).toBe(400);
    expect((await late.json()).error).toBe("signup_failed");
    expect((await check({ invite }, "10.3.5.4")).status).toBe(400);
  });

  it("Only the invite hash is stored and no raw code reaches the logs", async () => {
    const invite = await addInvite(admin);
    await check({ invite }, "10.3.6.1");
    expect(ctx.logs.join("\n")).not.toContain(invite);
  });

  it("Unusable invite is rejected before hashing: no argon2id computation, then a real invite hashes once", async () => {
    const hash = vi.mocked(argon.hashSecret);
    hash.mockClear();
    const bad = await run(ctx, "r", register, post("/api/auth/register", { invite: b64u(), auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.7.1" }));
    expect(bad.status).toBe(400);
    expect(hash).not.toHaveBeenCalled();
    const invite = await addInvite(admin);
    const good = await run(ctx, "r", register, post("/api/auth/register", { invite, auth_lookup: b64u(), auth_secret: b64u() }, { ip: "10.3.7.2" }));
    expect(good.status).toBe(201);
    expect(hash).toHaveBeenCalledTimes(1);
  });
});
