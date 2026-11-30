import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { appPool, ownerPool, seedEntry, seedUser } from "./helpers";

let app: pg.Pool;
let owner: pg.Pool;

const hash = (s: string) => createHash("sha256").update(s).digest();

beforeAll(() => {
  app = appPool();
  owner = ownerPool();
});
afterAll(async () => {
  await app.end();
  await owner.end();
});

describe("session_lookup", () => {
  let uid: string;
  const tokenOk = "token-sintetis-ok";

  beforeAll(async () => {
    uid = await seedUser(owner);
    const dead = await seedUser(owner, { disabled: true });
    const q = `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1,$2, now() + $3::interval)`;
    await owner.query(q, [uid, hash(tokenOk), "10 days"]);
    await owner.query(q, [uid, hash("token-kedaluwarsa"), "-1 day"]);
    await owner.query(q, [dead, hash("token-akun-nonaktif"), "10 days"]);
  });

  it("mengembalikan hanya identitas sesi untuk token valid", async () => {
    const r = await app.query("SELECT * FROM session_lookup($1)", [hash(tokenOk)]);
    expect(r.rows).toHaveLength(1);
    expect(Object.keys(r.rows[0]).sort()).toEqual(["created_at", "expires_at", "session_id", "user_id"]);
    expect(r.rows[0].user_id).toBe(uid);
  });

  it("token kedaluwarsa, akun nonaktif, atau acak = nol baris", async () => {
    for (const t of ["token-kedaluwarsa", "token-akun-nonaktif", "acak"]) {
      expect((await app.query("SELECT * FROM session_lookup($1)", [hash(t)])).rowCount).toBe(0);
    }
  });

  it("tidak bisa dipakai membaca tabel lain (masukan jahat hanya dicocokkan sebagai bytea)", async () => {
    const r = await app.query("SELECT * FROM session_lookup($1)", [Buffer.from("' OR 1=1 --")]);
    expect(r.rowCount).toBe(0);
    const cols = await app.query("SELECT * FROM session_lookup($1)", [hash(tokenOk)]);
    expect(Object.keys(cols.rows[0])).not.toContain("token_hash");
  });

  it("role aplikasi tidak bisa membaca token_hash maupun mengubah sesi di luar masa pakai", async () => {
    await expect(app.query("SELECT token_hash FROM sessions")).rejects.toThrow(/permission denied/);
    await expect(app.query("SELECT * FROM sessions")).rejects.toThrow(/permission denied/);
    await expect(app.query("UPDATE sessions SET user_id = user_id")).rejects.toThrow(/permission denied/);
  });
});

describe("keamanan fungsi SECURITY DEFINER", () => {
  const names = ["session_lookup", "reminders_due", "reminder_mark_sent", "push_subscription_delete", "push_subscription_ok"];

  it("search_path dikunci dan hanya role aplikasi boleh EXECUTE (bukan PUBLIC)", async () => {
    const r = await owner.query(
      `SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text AS acl
       FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname = ANY($1)`,
      [names],
    );
    expect(r.rows).toHaveLength(names.length);
    for (const f of r.rows) {
      expect(f.prosecdef).toBe(true);
      expect(f.proconfig.join()).toMatch(/search_path=pg_catalog, pg_temp/);
      expect(f.acl).toMatch(/dailycash_app=X/);
      expect(f.acl).not.toMatch(/(^\{|,)=X/); // tidak ada grant ke PUBLIC
    }
  });
});

describe("fungsi penjadwal pengingat", () => {
  // Rabu 2026-12-02, 13:05 UTC = 20:05 WIB (Asia/Jakarta, UTC+7)
  const NOW = "2026-12-02T13:05:00Z";
  let due: string;
  let skipEntry: string;
  let late: string;
  let wrongDay: string;
  let off: string;
  let secretEndpoint: string;

  async function mk(opts: { time: string; days?: number; enabled?: boolean; tz?: string }) {
    const u = await seedUser(owner, { tz: opts.tz });
    await owner.query("INSERT INTO reminders (user_id, enabled, time_local, days) VALUES ($1,$2,$3,$4)", [
      u,
      opts.enabled ?? true,
      opts.time,
      opts.days ?? 127,
    ]);
    const ep = `https://push.example/${randomUUID()}`;
    await owner.query("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,'P','A')", [u, ep]);
    return { u, ep };
  }

  beforeAll(async () => {
    const d = await mk({ time: "20:00" });
    due = d.u;
    secretEndpoint = d.ep;
    skipEntry = (await mk({ time: "20:00" })).u;
    await seedEntry(owner, skipEntry, "2026-12-02", "NOMINAL-RAHASIA-12345");
    late = (await mk({ time: "19:00" })).u;
    wrongDay = (await mk({ time: "20:00", days: 0b0000001 /* hanya Senin */ })).u;
    off = (await mk({ time: "20:00", enabled: false })).u;
  });

  const dueUsers = async (now: string) =>
    (await app.query("SELECT DISTINCT user_id FROM reminders_due($1)", [now])).rows.map((r) => r.user_id);

  it("mengembalikan yang jatuh tempo; melewati sudah-ada-entri, terlambat >30 menit, hari lain, nonaktif", async () => {
    const got = await dueUsers(NOW);
    expect(got).toContain(due);
    for (const x of [skipEntry, late, wrongDay, off]) expect(got).not.toContain(x);
  });

  it("tidak mengembalikan apa pun sebelum jam pengingat", async () => {
    expect(await dueUsers("2026-12-02T12:55:00Z")).not.toContain(due); // 19:55 WIB
  });

  it("zona waktu pengguna dipakai (bukan UTC)", async () => {
    const jkt = await mk({ time: "20:00", tz: "Asia/Jakarta" });
    const lon = await mk({ time: "20:00", tz: "Europe/London" }); // UTC+0 di Desember
    expect(await dueUsers("2026-12-02T13:05:00Z")).toContain(jkt.u);
    expect(await dueUsers("2026-12-02T13:05:00Z")).not.toContain(lon.u);
    expect(await dueUsers("2026-12-02T20:05:00Z")).toContain(lon.u);
  });

  it("zona waktu tidak valid tidak merusak penjadwal untuk pengguna lain", async () => {
    await mk({ time: "20:00", tz: "Bukan/Zona" });
    expect(await dueUsers(NOW)).toContain(due);
  });

  it("hanya kolom yang diperlukan; tidak membocorkan ciphertext/vault/token", async () => {
    const r = await app.query("SELECT * FROM reminders_due($1)", [NOW]);
    expect(Object.keys(r.rows[0]).sort()).toEqual(["auth", "endpoint", "local_date", "p256dh", "user_id"]);
    expect(JSON.stringify(r.rows)).not.toMatch(/NOMINAL-RAHASIA|CIPHER/);
    await expect(app.query("SELECT * FROM reminders_due($1)", ["'; SELECT * FROM entries --"])).rejects.toThrow();
  });

  it("klaim sekali per hari bersifat atomik", async () => {
    const [a, b] = await Promise.all([
      app.query("SELECT reminder_mark_sent($1, current_date) AS ok", [due]),
      app.query("SELECT reminder_mark_sent($1, current_date) AS ok", [due]),
    ]);
    expect([a.rows[0].ok, b.rows[0].ok].sort()).toEqual([false, true]);
  });

  it("klaim ditolak untuk tanggal yang jauh dari sekarang", async () => {
    const r = await app.query("SELECT reminder_mark_sent($1, current_date + 30) AS ok", [wrongDay]);
    expect(r.rows[0].ok).toBe(false);
  });

  it("hapus langganan mati hanya menyentuh endpoint itu", async () => {
    const before = (await owner.query("SELECT count(*)::int n FROM push_subscriptions")).rows[0].n;
    expect((await app.query("SELECT push_subscription_delete($1) AS ok", [secretEndpoint])).rows[0].ok).toBe(true);
    expect((await app.query("SELECT push_subscription_delete($1) AS ok", [secretEndpoint])).rows[0].ok).toBe(false);
    const after = (await owner.query("SELECT count(*)::int n FROM push_subscriptions")).rows[0].n;
    expect(after).toBe(before - 1);
  });

  it("push_subscription_ok menandai last_ok_at", async () => {
    const { ep } = await mk({ time: "21:00" });
    expect((await app.query("SELECT push_subscription_ok($1) AS ok", [ep])).rows[0].ok).toBe(true);
    const r = await owner.query("SELECT last_ok_at FROM push_subscriptions WHERE endpoint=$1", [ep]);
    expect(r.rows[0].last_ok_at).not.toBeNull();
  });
});
