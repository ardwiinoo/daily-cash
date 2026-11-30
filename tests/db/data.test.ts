import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { MAX_ENTRIES_PER_USER } from "@/lib/api/data-handlers";
import { decryptEntry, decryptVault, encryptEntry, encryptVault, type EntryPayload } from "@/lib/crypto/aead";
import { fromB64u, toB64u } from "@/lib/crypto/encoding";
import { ownerPool } from "./helpers";
import { api, cookieFrom, jsonOf, loginUser, ORIGIN, randomUUID, registerUser, req, type TestUser } from "./api-helpers";

let owner: pg.Pool;
let A: TestUser;
let B: TestUser;

beforeAll(async () => {
  process.env.DATABASE_URL = process.env.TEST_APP_URL;
  process.env.APP_ORIGIN = ORIGIN;
  process.env.AUTH_MIN_RESPONSE_MS = "0";
  owner = ownerPool();
  A = await registerUser(owner);
  B = await registerUser(owner);
});
afterAll(async () => {
  await owner.end();
  const { getPrisma } = await import("@/lib/db");
  await getPrisma().$disconnect();
});
beforeEach(() => resetRateLimits());

const payload = (over: Partial<EntryPayload> = {}): EntryPayload => ({ v: 1, amt: 15000, type: "out", cat: "makan", note: "sarapan", ts: "2026-12-01T07:00:00+07:00", ...over });

async function putEntry(u: TestUser, id: string, occurredOn: string, p: EntryPayload = payload()) {
  const sealed = await encryptEntry(u.keys.encKey, { userId: u.userId, entryId: id }, p);
  return api.data.putEntry(req("PUT", `/api/entries/${id}`, { cookie: u.cookie, body: { occurredOn, ciphertext: toB64u(sealed), keyVersion: 1 } }), id);
}
const list = async (u: TestUser, from = "2026-12-01", to = "2026-12-31") =>
  jsonOf(await api.data.listEntries(req("GET", `/api/entries?from=${from}&to=${to}`, { cookie: u.cookie })));

describe("rute tanpa cookie: semuanya 401", () => {
  it("setiap rute data dan sesi menolak permintaan anonim", async () => {
    const id = randomUUID();
    const rs = await Promise.all([
      api.data.listEntries(req("GET", "/api/entries?from=2026-12-01&to=2026-12-31")),
      api.data.putEntry(req("PUT", `/api/entries/${id}`, { body: {} }), id),
      api.data.deleteEntry(req("DELETE", `/api/entries/${id}`), id),
      api.data.getVault(req("GET", "/api/vault")),
      api.data.putVault(req("PUT", "/api/vault", { body: {} })),
      api.auth.me(req("GET", "/api/me")),
      api.auth.sessions(req("GET", "/api/auth/sessions")),
      api.auth.logoutAll(req("POST", "/api/auth/logout-all")),
    ]);
    expect(rs.map((r) => r.status)).toEqual(Array(8).fill(401));
  });
});

describe("entries: alur dan idempotensi (PRD 5, 8.8)", () => {
  it("PUT dengan id klien idempoten: kirim ulang tidak menggandakan", async () => {
    const id = randomUUID();
    const r1 = await putEntry(A, id, "2026-12-02");
    expect(r1.status).toBe(201);
    const r2 = await putEntry(A, id, "2026-12-02");
    expect(r2.status).toBe(200);
    expect((await owner.query("SELECT count(*)::int n FROM entries WHERE id=$1", [id])).rows[0].n).toBe(1);
  });

  it("ubah isi/tanggal lewat PUT yang sama; dekripsi di klien mengembalikan isi terbaru", async () => {
    const id = randomUUID();
    await putEntry(A, id, "2026-12-03", payload({ amt: 1000 }));
    await putEntry(A, id, "2026-12-04", payload({ amt: 2000, note: "revisi" }));
    const entries = (await list(A)).entries as Array<{ id: string; occurredOn: string; ciphertext: string; keyVersion: number }>;
    const e = entries.find((x) => x.id === id)!;
    expect(e.occurredOn).toBe("2026-12-04");
    const p = await decryptEntry(A.keys.encKey, { userId: A.userId, entryId: id }, fromB64u(e.ciphertext)!);
    expect(p.amt).toBe(2000);
    expect(p.note).toBe("revisi");
  });

  it("hapus lalu hapus lagi: 200 lalu 404", async () => {
    const id = randomUUID();
    await putEntry(A, id, "2026-12-05");
    expect((await api.data.deleteEntry(req("DELETE", `/api/entries/${id}`, { cookie: A.cookie }), id)).status).toBe(200);
    expect((await api.data.deleteEntry(req("DELETE", `/api/entries/${id}`, { cookie: A.cookie }), id)).status).toBe(404);
  });

  it("rentang tanggal: hanya dalam rentang, urut, dan rentang tak masuk akal ditolak", async () => {
    const u = await registerUser(owner);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    await putEntry(u, ids[0], "2026-11-30");
    await putEntry(u, ids[1], "2026-12-10");
    await putEntry(u, ids[2], "2027-01-01");
    const got = ((await list(u, "2026-12-01", "2026-12-31")).entries as Array<{ id: string }>).map((e) => e.id);
    expect(got).toEqual([ids[1]]);
    for (const [f, t] of [["2026-12-31", "2026-12-01"], ["2026-01-01", "2028-01-01"], ["x", "y"]]) {
      expect((await api.data.listEntries(req("GET", `/api/entries?from=${f}&to=${t}`, { cookie: u.cookie }))).status).toBe(400);
    }
  });

  it("validasi: ciphertext > 4 KB, terlalu pendek, bukan base64url, tanggal tidak sah, id bukan UUID", async () => {
    const id = randomUUID();
    const mk = (body: unknown, i: string = id) => api.data.putEntry(req("PUT", `/api/entries/${i}`, { cookie: A.cookie, body }), i);
    const ok = toB64u(new Uint8Array(40));
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: toB64u(new Uint8Array(4097)) })).status).toBe(400);
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: toB64u(new Uint8Array(10)) })).status).toBe(400);
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: "***" })).status).toBe(400);
    expect((await mk({ occurredOn: "2026-02-30", ciphertext: ok })).status).toBe(400);
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: ok, keyVersion: 0 })).status).toBe(400);
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: ok }, "bukan-uuid")).status).toBe(400);
    expect((await mk({ occurredOn: "2026-12-01", ciphertext: toB64u(new Uint8Array(4096)) })).status).toBe(201);
  });

  it("batas 50.000 entri per akun (baris baru ditolak, ubah yang ada tetap boleh)", async () => {
    const u = await registerUser(owner);
    await owner.query(
      `INSERT INTO entries (id, user_id, occurred_on, ciphertext)
       SELECT gen_random_uuid(), $1, DATE '2026-01-01' + (g % 300), '\\x00'::bytea FROM generate_series(1, $2) g`,
      [u.userId, MAX_ENTRIES_PER_USER],
    );
    const r = await putEntry(u, randomUUID(), "2026-12-01");
    expect(r.status).toBe(422);
    const existing = (await owner.query("SELECT id FROM entries WHERE user_id=$1 LIMIT 1", [u.userId])).rows[0].id as string;
    expect((await putEntry(u, existing, "2026-12-01")).status).toBe(200);
  });
});

describe("vault: kunci optimistis (PRD 8.3)", () => {
  it("versi bertambah; versi lama ditolak dengan data terkini", async () => {
    const u = await registerUser(owner);
    const put = async (name: string, expected: number) => {
      const sealed = await encryptVault(u.keys.encKey, u.userId, { v: 1, name });
      return api.data.putVault(req("PUT", "/api/vault", { cookie: u.cookie, body: { blob: toB64u(sealed), expectedVersion: expected } }));
    };
    const empty = await jsonOf(await api.data.getVault(req("GET", "/api/vault", { cookie: u.cookie })));
    expect(empty).toEqual({ blob: null, version: 0 });
    expect((await jsonOf(await put("satu", 0))).version).toBe(1);
    expect((await jsonOf(await put("dua", 1))).version).toBe(2);

    const stale = await put("tiga-basi", 1);
    expect(stale.status).toBe(409);
    const body = await jsonOf(stale);
    expect(body.version).toBe(2);
    expect((await decryptVault(u.keys.encKey, u.userId, fromB64u(body.blob as string)!)).name).toBe("dua");

    expect((await put("buat-ulang", 0)).status).toBe(409); // sudah ada, tidak boleh dibuat ulang
    const cur = await jsonOf(await api.data.getVault(req("GET", "/api/vault", { cookie: u.cookie })));
    expect(cur.version).toBe(2);
  });
});

describe("IDOR: A tidak bisa membaca, mengubah, atau menghapus milik B (PRD 13)", () => {
  let entryA: string;
  beforeAll(async () => {
    entryA = randomUUID();
    await putEntry(A, entryA, "2026-12-06", payload({ amt: 777777, note: "milik-A" }));
    const sealed = await encryptVault(A.keys.encKey, A.userId, { v: 1, name: "Pemilik A" });
    await api.data.putVault(req("PUT", "/api/vault", { cookie: A.cookie, body: { blob: toB64u(sealed), expectedVersion: 0 } }));
  });

  const ciphertextOf = async (id: string) => (await owner.query("SELECT ciphertext, user_id FROM entries WHERE id=$1", [id])).rows[0];

  it("B tidak melihat entri A di daftar (walau rentangnya mencakup tanggal A)", async () => {
    const ids = ((await list(B)).entries as Array<{ id: string }>).map((e) => e.id);
    expect(ids).not.toContain(entryA);
    const idsA = ((await list(A)).entries as Array<{ id: string }>).map((e) => e.id);
    expect(idsA).toContain(entryA);
  });

  it("B yang tahu persis id entri A: ubah ditolak (409), data A utuh, pemilik tidak berpindah", async () => {
    const before = await ciphertextOf(entryA);
    const sealed = await encryptEntry(B.keys.encKey, { userId: B.userId, entryId: entryA }, payload({ amt: 1, note: "diretas" }));
    const res = await api.data.putEntry(req("PUT", `/api/entries/${entryA}`, { cookie: B.cookie, body: { occurredOn: "2026-12-07", ciphertext: toB64u(sealed) } }), entryA);
    expect(res.status).toBe(409);
    const after = await ciphertextOf(entryA);
    expect(Buffer.from(after.ciphertext).equals(Buffer.from(before.ciphertext))).toBe(true);
    expect(after.user_id).toBe(A.userId);
  });

  it("B yang tahu persis id entri A: hapus = 404 (sama dengan tidak ada), data A utuh", async () => {
    const res = await api.data.deleteEntry(req("DELETE", `/api/entries/${entryA}`, { cookie: B.cookie }), entryA);
    expect(res.status).toBe(404);
    const ghost = await api.data.deleteEntry(req("DELETE", `/api/entries/${randomUUID()}`, { cookie: B.cookie }), randomUUID());
    expect(ghost.status).toBe(404);
    expect(await jsonOf(res)).toEqual(await jsonOf(ghost));
    expect((await ciphertextOf(entryA)).user_id).toBe(A.userId);
  });

  it("identitas yang dikirim klien (body, query, header) diabaikan: baris selalu milik pemilik cookie", async () => {
    const id = randomUUID();
    const sealed = await encryptEntry(B.keys.encKey, { userId: B.userId, entryId: id }, payload());
    const res = await api.data.putEntry(
      req("PUT", `/api/entries/${id}?userId=${A.userId}`, {
        cookie: B.cookie,
        headers: { "x-user-id": A.userId },
        body: { occurredOn: "2026-12-08", ciphertext: toB64u(sealed), userId: A.userId, user_id: A.userId, userCode: A.userId },
      }),
      id,
    );
    expect(res.status).toBe(201);
    expect((await ciphertextOf(id)).user_id).toBe(B.userId);
    const asA = ((await list(A)).entries as Array<{ id: string }>).map((e) => e.id);
    expect(asA).not.toContain(id);
  });

  it("vault: B tidak membaca vault A dan tidak menimpanya", async () => {
    const getB = await jsonOf(await api.data.getVault(req("GET", "/api/vault", { cookie: B.cookie })));
    expect(getB).toEqual({ blob: null, version: 0 });
    const sealed = await encryptVault(B.keys.encKey, B.userId, { v: 1, name: "Pemilik B" });
    const put = await api.data.putVault(req("PUT", "/api/vault", { cookie: B.cookie, body: { blob: toB64u(sealed), expectedVersion: 0 } }));
    expect(put.status).toBe(200);
    const a = await jsonOf(await api.data.getVault(req("GET", "/api/vault", { cookie: A.cookie })));
    const pa = await decryptVault(A.keys.encKey, A.userId, fromB64u(a.blob as string)!);
    expect(pa.name).toBe("Pemilik A");
    // blob A tidak terbuka dengan kunci B (dan sebaliknya): kripto menahan walau RLS gagal
    await expect(decryptVault(B.keys.encKey, B.userId, fromB64u(a.blob as string)!)).rejects.toThrow();
  });

  it("B tidak melihat/menghapus sesi A; keluar-semua oleh B tidak menyentuh A", async () => {
    const lb = (await jsonOf(await api.auth.sessions(req("GET", "/api/auth/sessions", { cookie: B.cookie })))).sessions as Array<{ id: string }>;
    const sidA = (await owner.query("SELECT id FROM sessions WHERE user_id=$1", [A.userId])).rows.map((r) => r.id);
    for (const s of lb) expect(sidA).not.toContain(s.id);
    const before = (await owner.query("SELECT count(*)::int n FROM sessions WHERE user_id=$1", [A.userId])).rows[0].n;
    const C = await registerUser(owner);
    await api.auth.logoutAll(req("POST", "/api/auth/logout-all", { cookie: C.cookie }));
    expect((await owner.query("SELECT count(*)::int n FROM sessions WHERE user_id=$1", [A.userId])).rows[0].n).toBe(before);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: A.cookie }))).status).toBe(200);
  });

  it("ciphertext A yang diunggah B ke entri B tidak terbuka (AAD mengikat pemilik dan id)", async () => {
    const stolen = (await ciphertextOf(entryA)).ciphertext as Buffer;
    const idB = randomUUID();
    const res = await api.data.putEntry(
      req("PUT", `/api/entries/${idB}`, { cookie: B.cookie, body: { occurredOn: "2026-12-09", ciphertext: toB64u(stolen) } }),
      idB,
    );
    expect(res.status).toBe(201); // server tidak bisa menilai isi...
    await expect(decryptEntry(B.keys.encKey, { userId: B.userId, entryId: idB }, new Uint8Array(stolen))).rejects.toThrow(); // ...klien menolaknya
    await expect(decryptEntry(A.keys.encKey, { userId: A.userId, entryId: idB }, new Uint8Array(stolen))).rejects.toThrow();
  });
});

describe("properti: basis data tidak memuat nominal, kategori, atau catatan terbaca", () => {
  it("setelah alur lengkap, kata dan angka yang dimasukkan tidak ada di basis data mana pun", async () => {
    const u = await registerUser(owner);
    const needles = ["NASIGORENGZETA", "catatanrahasiaxyz", "7321987", "kategoriunikqq", "PenggunaViona"];
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const [i, id] of ids.entries()) {
      const r = await putEntry(u, id, `2026-12-1${i}`, payload({ amt: 7321987 + i * 1000, cat: "kategoriunikqq", note: `NASIGORENGZETA-${i} catatanrahasiaxyz` }));
      expect(r.status).toBe(201);
    }
    const sealed = await encryptVault(u.keys.encKey, u.userId, { v: 1, name: "PenggunaViona", categories: [{ id: "kategoriunikqq", nama: "Nasi" }], target: 7321987 });
    await api.data.putVault(req("PUT", "/api/vault", { cookie: u.cookie, body: { blob: toB64u(sealed), expectedVersion: 0 } }));
    await putEntry(u, ids[0], "2026-12-20", payload({ amt: 7321988, note: "diubah NASIGORENGZETA" })); // ubah
    await api.data.deleteEntry(req("DELETE", `/api/entries/${ids[2]}`, { cookie: u.cookie }), ids[2]); // hapus

    // alur klien benar: bisa didekripsi kembali
    const got = ((await list(u)).entries as Array<{ id: string; ciphertext: string }>).find((e) => e.id === ids[0])!;
    expect((await decryptEntry(u.keys.encKey, { userId: u.userId, entryId: ids[0] }, fromB64u(got.ciphertext)!)).note).toContain("NASIGORENGZETA");

    // Pindai SELURUH isi basis data: setiap baris setiap tabel, sebagai teks dan sebagai hex byte.
    const tables = (await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE '\_prisma%'")).rows.map((r) => r.tablename as string);
    const haystacks: string[] = [];
    for (const t of tables) {
      const rows = await owner.query(`SELECT x::text AS txt, convert_from(decode(encode(x::text::bytea, 'hex'), 'hex'), 'SQL_ASCII') AS raw FROM "${t}" x`);
      for (const r of rows.rows) haystacks.push(r.txt, r.raw);
    }
    // kolom bytea sebagai latin1 (byte mentah)
    for (const [t, c] of [["entries", "ciphertext"], ["vault", "blob"]] as const) {
      const rows = await owner.query(`SELECT ${c} AS b FROM ${t}`);
      for (const r of rows.rows) haystacks.push(Buffer.from(r.b).toString("latin1"), Buffer.from(r.b).toString("hex"));
    }
    // kata frasa dan rahasia login juga tidak boleh ada
    needles.push(u.secret, Buffer.from(u.keys.authSecret).toString("hex"), u.phrase.slice(0, 4).join(" "));
    const all = haystacks.join("\n");
    expect(all.length).toBeGreaterThan(500); // pindaian benar-benar membaca data
    for (const n of needles) expect(all, `ditemukan "${n}" di basis data`).not.toContain(n);
    // nominal dalam bentuk biner (JSON "amt":73219) juga tidak ada
    expect(all).not.toContain('"amt"');
  });

  it("satu-satunya kolom isi yang terbaca di entries adalah occurred_on", async () => {
    const cols = await owner.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name='entries' AND table_schema='public' ORDER BY ordinal_position`,
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual(["id", "user_id", "occurred_on", "ciphertext", "key_version", "created_at", "updated_at"]);
  });
});

describe("batas tanggal, hapus semua data, hapus akun (Fase 3)", () => {
  const del = (path: string, h: (r: Request) => Promise<Response>, u: TestUser | null, body: unknown = { confirm: "HAPUS" }, origin?: string | null) =>
    h(req("DELETE", path, { cookie: u?.cookie, body, origin }));

  it("bounds: hanya milik sendiri; kosong = null; anonim 401", async () => {
    const u = await registerUser(owner);
    expect(await jsonOf(await api.data.entryBounds(req("GET", "/api/entries/bounds", { cookie: u.cookie })))).toEqual({ min: null, max: null });
    await putEntry(u, randomUUID(), "2026-03-05");
    await putEntry(u, randomUUID(), "2026-11-20");
    expect(await jsonOf(await api.data.entryBounds(req("GET", "/api/entries/bounds", { cookie: u.cookie })))).toEqual({ min: "2026-03-05", max: "2026-11-20" });
    const other = await registerUser(owner);
    await putEntry(other, randomUUID(), "2020-01-01");
    expect((await jsonOf(await api.data.entryBounds(req("GET", "/api/entries/bounds", { cookie: u.cookie })))).min).toBe("2026-03-05");
    expect((await api.data.entryBounds(req("GET", "/api/entries/bounds"))).status).toBe(401);
  });

  it("hapus semua data: butuh kata HAPUS, Origin, dan sesi; hanya data pemilik cookie yang hilang", async () => {
    const a = await registerUser(owner);
    const b = await registerUser(owner);
    for (const u of [a, b]) {
      await putEntry(u, randomUUID(), "2026-12-01");
      const sealed = await encryptVault(u.keys.encKey, u.userId, { v: 1, name: "x" });
      await api.data.putVault(req("PUT", "/api/vault", { cookie: u.cookie, body: { blob: toB64u(sealed), expectedVersion: 0 } }));
    }
    expect((await del("/api/data", api.data.deleteAllData, null)).status).toBe(401);
    expect((await del("/api/data", api.data.deleteAllData, a, { confirm: "hapus" })).status).toBe(400);
    expect((await del("/api/data", api.data.deleteAllData, a, {})).status).toBe(400);
    expect((await del("/api/data", api.data.deleteAllData, a, { confirm: "HAPUS" }, null)).status).toBe(403);
    expect((await del("/api/data", api.data.deleteAllData, a, { confirm: "HAPUS" }, "https://jahat.example")).status).toBe(403);
    const count = async (t: string, u: TestUser) => (await owner.query(`SELECT count(*)::int n FROM ${t} WHERE user_id=$1`, [u.userId])).rows[0].n as number;
    expect([await count("entries", a), await count("vault", a)]).toEqual([1, 1]); // semua penolakan di atas tidak menghapus apa pun

    const ok = await del("/api/data", api.data.deleteAllData, a);
    expect(ok.status).toBe(200);
    expect([await count("entries", a), await count("vault", a)]).toEqual([0, 0]);
    expect([await count("entries", b), await count("vault", b)]).toEqual([1, 1]); // B utuh
    expect((await api.auth.me(req("GET", "/api/me", { cookie: a.cookie }))).status).toBe(200); // akun dan sesi tetap
  });

  it("hapus akun: cascade ke semua data dan sesi pemilik; pengguna lain utuh; cookie dihapus", async () => {
    const a = await registerUser(owner);
    const b = await registerUser(owner);
    await putEntry(a, randomUUID(), "2026-12-01");
    await putEntry(b, randomUUID(), "2026-12-01");
    const a2 = await loginUser(a);
    expect(a2.status).toBe(200);
    expect((await del("/api/account", api.auth.deleteAccount, null)).status).toBe(401);
    expect((await del("/api/account", api.auth.deleteAccount, a, { confirm: "ya" })).status).toBe(400);
    expect((await del("/api/account", api.auth.deleteAccount, a, { confirm: "HAPUS" }, null)).status).toBe(403);
    expect((await owner.query("SELECT count(*)::int n FROM users WHERE id=$1", [a.userId])).rows[0].n).toBe(1);

    const res = await del("/api/account", api.auth.deleteAccount, a);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
    for (const t of ["users WHERE id", "entries WHERE user_id", "sessions WHERE user_id", "vault WHERE user_id"]) {
      expect((await owner.query(`SELECT count(*)::int n FROM ${t}=$1`, [a.userId])).rows[0].n).toBe(0);
    }
    expect((await api.auth.me(req("GET", "/api/me", { cookie: a.cookie }))).status).toBe(401);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: cookieFrom(a2)! }))).status).toBe(401);
    expect((await owner.query("SELECT count(*)::int n FROM entries WHERE user_id=$1", [b.userId])).rows[0].n).toBe(1);
    expect((await api.auth.me(req("GET", "/api/me", { cookie: b.cookie }))).status).toBe(200);
  });
});
