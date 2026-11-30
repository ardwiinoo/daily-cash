import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { toB64u } from "@/lib/crypto/encoding";
import { deriveAccountKeys } from "@/lib/crypto/derive";
import { entropyToPhrase, generateEntropy } from "@/lib/crypto/mnemonic";
import { ABSOLUTE_MS } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { ownerPool } from "./helpers";
import { api, cookieFrom, freshIp, jsonOf, loginUser, makeInvite, ORIGIN, registerUser, req } from "./api-helpers";

let owner: pg.Pool;

beforeAll(async () => {
  process.env.DATABASE_URL = process.env.TEST_APP_URL;
  process.env.APP_ORIGIN = ORIGIN;
  process.env.AUTH_MIN_RESPONSE_MS = "0";
  owner = ownerPool();
});
afterAll(async () => {
  await owner.end();
  const { getPrisma } = await import("@/lib/db");
  await getPrisma().$disconnect();
});
beforeEach(() => resetRateLimits());

async function newKeys() {
  const entropy = generateEntropy();
  const keys = await deriveAccountKeys(entropy);
  return { entropy, keys, lookup: toB64u(keys.authLookup), secret: toB64u(keys.authSecret) };
}

describe("undangan dan pendaftaran (PRD 6.3)", () => {
  it("undangan hanya bisa dipakai sekali", async () => {
    const invite = await makeInvite(owner);
    const a = await newKeys();
    const b = await newKeys();
    const ip = freshIp();
    const r1 = await api.auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: a.lookup, authSecret: a.secret }, ip }));
    expect(r1.status).toBe(201);
    const r2 = await api.auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: b.lookup, authSecret: b.secret }, ip }));
    expect(r2.status).toBe(403);
    const n = await owner.query("SELECT count(*)::int n FROM users WHERE auth_lookup = $1", [Buffer.from(b.keys.authLookup)]);
    expect(n.rows[0].n).toBe(0); // akun kedua tidak terbentuk (transaksi dibatalkan)
  });

  it("undangan kedaluwarsa, tidak dikenal, dan tanpa undangan ditolak", async () => {
    const expired = await makeInvite(owner, { expiresInDays: -1 });
    const k = await newKeys();
    const ip = freshIp();
    for (const invite of [expired, "x".repeat(43), "pendek"]) {
      const r = await api.auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: k.lookup, authSecret: k.secret }, ip }));
      expect([400, 403]).toContain(r.status);
    }
    const none = await api.auth.register(req("POST", "/api/auth/register", { body: { authLookup: k.lookup, authSecret: k.secret }, ip }));
    expect(none.status).toBe(400);
    expect((await owner.query("SELECT count(*)::int n FROM users WHERE auth_lookup=$1", [Buffer.from(k.keys.authLookup)])).rows[0].n).toBe(0);
  });

  it("hanya hash undangan yang tersimpan", async () => {
    const invite = await makeInvite(owner);
    const rows = await owner.query("SELECT token_hash FROM invites WHERE token_hash = $1", [hashToken(invite)]);
    expect(rows.rowCount).toBe(1);
    const all = await owner.query("SELECT i::text AS t FROM invites i");
    for (const r of all.rows) expect(r.t).not.toContain(invite);
  });

  it("server menyimpan auth_lookup dan argon2id(auth_secret); rahasia dan kunci enkripsi tidak ada di basis data", async () => {
    const u = await registerUser(owner);
    const row = await owner.query("SELECT auth_lookup, auth_hash FROM users WHERE id=$1", [u.userId]);
    expect(Buffer.from(row.rows[0].auth_lookup).toString("hex")).toBe(Buffer.from(u.keys.authLookup).toString("hex"));
    expect(row.rows[0].auth_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(row.rows[0].auth_hash).not.toContain(u.secret);
    const dump = (await owner.query("SELECT u::text t FROM users u WHERE id=$1", [u.userId])).rows[0].t as string;
    expect(dump).not.toContain(u.secret);
    expect(dump).not.toContain(Buffer.from(u.keys.authSecret).toString("hex"));
  });

  it("pendaftaran dibatasi 10 per jam per IP", async () => {
    const ip = freshIp();
    const k = await newKeys();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const r = await api.auth.register(req("POST", "/api/auth/register", { body: { invite: "x".repeat(43), authLookup: k.lookup, authSecret: k.secret }, ip }));
      last = r.status;
    }
    expect(last).toBe(429);
  });

  it("frasa yang sama tidak bisa mendaftar dua kali (409) dan undangan tetap utuh", async () => {
    const u = await registerUser(owner);
    const invite = await makeInvite(owner);
    const r = await api.auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: u.lookup, authSecret: u.secret }, ip: freshIp() }));
    expect(r.status).toBe(409);
    expect(await api.auth.inviteIsValid(invite)).toBe(true);
  });

  it("inviteIsValid: valid, terpakai, kedaluwarsa", async () => {
    const ok = await makeInvite(owner);
    const exp = await makeInvite(owner, { expiresInDays: -1 });
    expect(await api.auth.inviteIsValid(ok)).toBe(true);
    expect(await api.auth.inviteIsValid(exp)).toBe(false);
    expect(await api.auth.inviteIsValid("tidak-ada-tidak-ada-tidak-ada")).toBe(false);
    await registerUserWithInvite(ok);
    expect(await api.auth.inviteIsValid(ok)).toBe(false);
  });
});

async function registerUserWithInvite(invite: string) {
  const k = await newKeys();
  const r = await api.auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: k.lookup, authSecret: k.secret }, ip: freshIp() }));
  expect(r.status).toBe(201);
}

describe("login dan pembatasan laju (PRD 6.4)", () => {
  it("login benar memberi cookie __Host-session dengan atribut yang benar", async () => {
    const u = await registerUser(owner);
    const res = await loginUser(u);
    expect(res.status).toBe(200);
    const sc = res.headers.get("set-cookie")!;
    expect(sc).toMatch(/^__Host-session=[A-Za-z0-9_-]{43};/);
    for (const a of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=2592000"]) expect(sc).toContain(a);
    expect(sc).not.toMatch(/Domain=/i);
    expect((await jsonOf(res)).userId).toBe(u.userId);
  });

  it("pesan galat sama untuk akun tidak ada dan rahasia salah", async () => {
    const u = await registerUser(owner);
    const wrong = await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: u.lookup, authSecret: toB64u(new Uint8Array(32)) }, ip: freshIp() }));
    const k = await newKeys();
    const none = await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: k.lookup, authSecret: k.secret }, ip: freshIp() }));
    expect(wrong.status).toBe(401);
    expect(none.status).toBe(401);
    expect(await jsonOf(wrong)).toEqual({ error: "Frasa tidak cocok" });
    expect(await jsonOf(none)).toEqual({ error: "Frasa tidak cocok" });
  });

  it("6 percobaan gagal: yang keenam diblokir, bahkan dengan frasa benar", async () => {
    const u = await registerUser(owner);
    const bad = await newKeys();
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const r = await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: u.lookup, authSecret: bad.secret }, ip }));
      expect(r.status).toBe(401);
    }
    const sixth = await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: u.lookup, authSecret: bad.secret }, ip }));
    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers.get("retry-after"))).toBeGreaterThan(0);
    // frasa benar dari IP lain tetap diblokir (per auth_lookup)
    expect((await loginUser(u, freshIp())).status).toBe(429);
    // IP yang sama dengan akun lain juga diblokir (per IP)
    const other = await registerUser(owner);
    expect((await loginUser(other, ip)).status).toBe(429);
    // IP lain + akun lain tidak terdampak
    expect((await loginUser(other, freshIp())).status).toBe(200);
  });

  it("kegagalan per IP lintas banyak akun tebakan juga diblokir", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const k = await newKeys();
      expect((await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: k.lookup, authSecret: k.secret }, ip }))).status).toBe(401);
    }
    const k = await newKeys();
    expect((await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: k.lookup, authSecret: k.secret }, ip }))).status).toBe(429);
  });

  it("akun nonaktif tidak bisa login", async () => {
    const u = await registerUser(owner);
    await owner.query("UPDATE users SET disabled = true WHERE id=$1", [u.userId]);
    expect((await loginUser(u)).status).toBe(401);
  });

  it("masukan rusak ditolak 400", async () => {
    for (const body of [{}, { authLookup: "a", authSecret: "b" }, { authLookup: 1, authSecret: 2 }]) {
      expect((await api.auth.login(req("POST", "/api/auth/login", { body, ip: freshIp() }))).status).toBe(400);
    }
  });
});

describe("sesi (PRD 6.2)", () => {
  it("token tidak disimpan polos; hanya SHA-256 (32 byte)", async () => {
    const u = await registerUser(owner);
    const token = u.cookie.split("=")[1];
    const rows = await owner.query("SELECT token_hash FROM sessions WHERE user_id=$1", [u.userId]);
    expect(rows.rows).toHaveLength(1);
    expect(Buffer.from(rows.rows[0].token_hash)).toEqual(hashToken(token));
    const dump = (await owner.query("SELECT s::text t FROM sessions s WHERE user_id=$1", [u.userId])).rows[0].t as string;
    expect(dump).not.toContain(token);
  });

  it("identitas hanya dari cookie: tanpa cookie, cookie palsu, dan token acak = 401", async () => {
    expect((await api.auth.me(req("GET", "/api/me"))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: "__Host-session=palsu" }))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: `__Host-session=${"A".repeat(43)}` }))).status).toBe(401);
    // cookie dengan nama lain (tanpa __Host-) tidak diterima
    const u = await registerUser(owner);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie.replace("__Host-", "") }))).status).toBe(401);
  });

  it("kedaluwarsa: sesi lewat masa berlaku ditolak", async () => {
    const u = await registerUser(owner);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(200);
    await owner.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id=$1", [u.userId]);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(401);
  });

  it("berjalan: dipakai memperpanjang sampai 30 hari", async () => {
    const u = await registerUser(owner);
    await owner.query("UPDATE sessions SET expires_at = now() + interval '1 day' WHERE user_id=$1", [u.userId]);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(200);
    const r = await owner.query("SELECT extract(epoch FROM (expires_at - now()))/86400 AS days FROM sessions WHERE user_id=$1", [u.userId]);
    expect(Number(r.rows[0].days)).toBeGreaterThan(29);
  });

  it("batas mutlak 90 hari: tidak bisa diperpanjang lagi", async () => {
    const u = await registerUser(owner);
    await owner.query("UPDATE sessions SET created_at = now() - interval '91 days', expires_at = now() + interval '10 days' WHERE user_id=$1", [u.userId]);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(401);
    expect((await owner.query("SELECT count(*)::int n FROM sessions WHERE user_id=$1", [u.userId])).rows[0].n).toBe(0);
    // dekat batas: perpanjangan tidak melewati created_at + 90 hari
    const v = await registerUser(owner);
    await owner.query("UPDATE sessions SET created_at = now() - interval '85 days', expires_at = now() + interval '1 day' WHERE user_id=$1", [v.userId]);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: v.cookie }))).status).toBe(200);
    const r = await owner.query("SELECT extract(epoch FROM (expires_at - created_at)) * 1000 AS ms FROM sessions WHERE user_id=$1", [v.userId]);
    expect(Number(r.rows[0].ms)).toBeLessThanOrEqual(ABSOLUTE_MS + 1000);
  });

  it("keluar dari perangkat ini mencabut hanya sesi itu", async () => {
    const u = await registerUser(owner);
    const second = await loginUser(u);
    const cookie2 = cookieFrom(second)!;
    const out = await api.auth.logout(req("POST", "/api/auth/logout", { cookie: u.cookie }));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: cookie2 }))).status).toBe(200);
  });

  it("keluar dari semua perangkat mencabut semua sesi pengguna itu saja", async () => {
    const a = await registerUser(owner);
    const b = await registerUser(owner);
    const a2 = cookieFrom(await loginUser(a))!;
    const list = await jsonOf(await api.auth.sessions(req("GET", "/api/auth/sessions", { cookie: a.cookie })));
    expect((list.sessions as unknown[]).length).toBe(2);
    const out = await api.auth.logoutAll(req("POST", "/api/auth/logout-all", { cookie: a2 }));
    expect(out.status).toBe(200);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: a.cookie }))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: a2 }))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: b.cookie }))).status).toBe(200);
  });

  it("daftar perangkat hanya milik sendiri, tanpa IP, dengan label ringkas", async () => {
    const a = await registerUser(owner);
    const b = await registerUser(owner);
    const la = await jsonOf(await api.auth.sessions(req("GET", "/api/auth/sessions", { cookie: a.cookie })));
    const lb = await jsonOf(await api.auth.sessions(req("GET", "/api/auth/sessions", { cookie: b.cookie })));
    const sa = la.sessions as Array<Record<string, unknown>>;
    const sb = lb.sessions as Array<Record<string, unknown>>;
    expect(sa).toHaveLength(1);
    expect(sa[0].current).toBe(true);
    expect(sa[0].deviceLabel).toBe("Chrome di Linux");
    expect(Object.keys(sa[0]).sort()).toEqual(["createdAt", "current", "deviceLabel", "id", "lastUsedAt"]);
    expect(sa[0].id).not.toBe(sb[0].id);
  });

  it("frasa dari 12 kata bisa dipakai login ulang (konteks bersih)", async () => {
    const u = await registerUser(owner);
    const { phraseToEntropy } = await import("@/lib/crypto/mnemonic");
    const e = phraseToEntropy(u.phrase)!;
    expect(entropyToPhrase(e)).toEqual(u.phrase);
    const keys = await deriveAccountKeys(e);
    const res = await api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: toB64u(keys.authLookup), authSecret: toB64u(keys.authSecret) }, ip: freshIp() }));
    expect(res.status).toBe(200);
    expect((await jsonOf(res)).userId).toBe(u.userId);
  });
});

describe("CSRF: pemeriksaan Origin (PRD 6.2)", () => {
  it("metode pengubah data tanpa Origin atau dengan Origin lain ditolak 403 di semua rute", async () => {
    const u = await registerUser(owner);
    const id = crypto.randomUUID();
    const calls: Array<() => Promise<Response>> = [
      (o?: never) => api.auth.logout(req("POST", "/api/auth/logout", { cookie: u.cookie, origin: o ?? null })),
      () => api.auth.logoutAll(req("POST", "/api/auth/logout-all", { cookie: u.cookie, origin: null })),
      () => api.auth.login(req("POST", "/api/auth/login", { body: { authLookup: u.lookup, authSecret: u.secret }, origin: null })),
      () => api.auth.register(req("POST", "/api/auth/register", { body: {}, origin: null })),
      () => api.data.putEntry(req("PUT", `/api/entries/${id}`, { cookie: u.cookie, body: {}, origin: null }), id),
      () => api.data.deleteEntry(req("DELETE", `/api/entries/${id}`, { cookie: u.cookie, origin: null }), id),
      () => api.data.putVault(req("PUT", "/api/vault", { cookie: u.cookie, body: {}, origin: null })),
      () => api.auth.logoutAll(req("POST", "/api/auth/logout-all", { cookie: u.cookie, origin: "https://jahat.example" })),
      () => api.data.putVault(req("PUT", "/api/vault", { cookie: u.cookie, body: {}, origin: "http://kas.test.jahat.example" })),
    ];
    for (const c of calls) expect((await c()).status).toBe(403);
    // sesi tidak tercabut oleh permintaan lintas-origin
    expect((await api.auth.me(req("GET", "/api/me", { cookie: u.cookie }))).status).toBe(200);
  });
});
