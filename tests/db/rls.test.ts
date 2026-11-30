import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { appPool, asUser, ownerPool, seedEntry, seedUser } from "./helpers";

let app: pg.Pool;
let owner: pg.Pool;
let userA: string;
let userB: string;
let entryA: string;
let entryB: string;

beforeAll(async () => {
  app = appPool();
  owner = ownerPool();
  userA = await seedUser(owner);
  userB = await seedUser(owner);
  entryA = await seedEntry(owner, userA, "2026-11-01");
  entryB = await seedEntry(owner, userB, "2026-11-02");
  for (const u of [userA, userB]) {
    await owner.query("INSERT INTO vault (user_id, blob, version) VALUES ($1, $2, 1)", [u, Buffer.from("blob")]);
    await owner.query("INSERT INTO reminders (user_id, enabled) VALUES ($1, true)", [u]);
    await owner.query(
      "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, 'p', 'a')",
      [u, `https://push.example/${u}`],
    );
  }
});
afterAll(async () => {
  await app.end();
  await owner.end();
});

describe("role aplikasi", () => {
  it("bukan superuser, tanpa BYPASSRLS/CREATEROLE/CREATEDB", async () => {
    const r = await app.query(
      "SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user",
    );
    expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
  });

  it("bukan pemilik tabel mana pun", async () => {
    const r = await app.query(
      "SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind='r' AND pg_get_userbyid(relowner) = current_user",
    );
    expect(r.rows).toEqual([]);
  });

  it("tidak bisa membuat role, database, atau tabel", async () => {
    await expect(app.query("CREATE ROLE x_hack")).rejects.toThrow();
    await expect(app.query("CREATE DATABASE x_hack")).rejects.toThrow();
    await expect(app.query("CREATE TABLE public.x_hack (a int)")).rejects.toThrow();
  });

  it("tidak bisa menonaktifkan RLS atau mengubah kebijakan", async () => {
    await expect(app.query("ALTER TABLE entries DISABLE ROW LEVEL SECURITY")).rejects.toThrow();
    await expect(app.query("ALTER TABLE entries NO FORCE ROW LEVEL SECURITY")).rejects.toThrow();
    await expect(app.query("DROP POLICY user_isolation ON entries")).rejects.toThrow();
    await expect(app.query("ALTER ROLE dailycash_app BYPASSRLS")).rejects.toThrow();
    await expect(app.query("SET ROLE dailycash_migrate")).rejects.toThrow();
  });

  it("row_security=off tidak melewati RLS (kueri ditolak)", async () => {
    const c = await app.connect();
    try {
      await c.query("SET row_security = off");
      await expect(c.query("SELECT * FROM entries")).rejects.toThrow(/row-level security/i);
      await c.query("RESET row_security");
    } finally {
      c.release();
    }
  });

  it("tabel isi RLS aktif dan FORCE", async () => {
    const r = await app.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
       WHERE relname IN ('entries','vault','reminders','push_subscriptions') ORDER BY relname`,
    );
    expect(r.rows).toHaveLength(4);
    for (const row of r.rows) expect(row).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
  });
});

describe("RLS", () => {
  const tables = ["entries", "vault", "reminders", "push_subscriptions"];

  it.each(tables)("%s: tanpa app.user_id mengembalikan nol baris", async (t) => {
    const r = await app.query(`SELECT count(*)::int AS n FROM ${t}`);
    expect(r.rows[0].n).toBe(0);
  });

  it.each(tables)("%s: setelah transaksi ber-user selesai, koneksi yang sama kembali nol baris", async (t) => {
    // setting yang tersisa bernilai string kosong (bukan NULL): jangan galat cast / bocor
    const c = await app.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.user_id', $1, true)", [userA]);
      expect((await c.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n).toBe(1);
      await c.query("COMMIT");
      expect((await c.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n).toBe(0);
    } finally {
      c.release();
    }
  });

  it.each(tables)("%s: pengguna A hanya melihat barisnya sendiri", async (t) => {
    const rows = await asUser(app, userA, (c) => c.query(`SELECT user_id FROM ${t}`));
    expect(rows.rows.map((r) => r.user_id)).toEqual([userA]);
  });

  it("app.user_id berisi sampah menghasilkan galat, bukan data", async () => {
    await expect(asUser(app, "bukan-uuid", (c) => c.query("SELECT * FROM entries"))).rejects.toThrow();
  });

  it("A tidak bisa membaca, mengubah, atau menghapus entri B (IDOR)", async () => {
    await asUser(app, userA, async (c) => {
      expect((await c.query("SELECT 1 FROM entries WHERE id=$1", [entryB])).rowCount).toBe(0);
      expect((await c.query("UPDATE entries SET ciphertext='x' WHERE id=$1", [entryB])).rowCount).toBe(0);
      expect((await c.query("DELETE FROM entries WHERE id=$1", [entryB])).rowCount).toBe(0);
    });
    const still = await owner.query("SELECT ciphertext FROM entries WHERE id=$1", [entryB]);
    expect(still.rows[0].ciphertext.toString()).toBe("CIPHER-SINTETIS");
  });

  it("A tidak bisa menyisipkan baris atas nama B atau memindahkan barisnya ke B", async () => {
    await expect(
      asUser(app, userA, (c) =>
        c.query("INSERT INTO entries (id,user_id,occurred_on,ciphertext) VALUES ($1,$2,'2026-11-03','x')", [randomUUID(), userB]),
      ),
    ).rejects.toThrow(/row-level security/i);
    await expect(
      asUser(app, userA, (c) => c.query("UPDATE entries SET user_id=$1 WHERE id=$2", [userB, entryA])),
    ).rejects.toThrow(/row-level security/i);
  });

  it("A bisa menyisipkan dan mengubah miliknya; id dari klien idempoten", async () => {
    const id = randomUUID();
    await asUser(app, userA, (c) =>
      c.query("INSERT INTO entries (id,user_id,occurred_on,ciphertext) VALUES ($1,$2,'2026-11-04','x')", [id, userA]),
    );
    await asUser(app, userA, async (c) => {
      const r = await c.query(
        "INSERT INTO entries (id,user_id,occurred_on,ciphertext) VALUES ($1,$2,'2026-11-04','x') ON CONFLICT (id) DO NOTHING",
        [id, userA],
      );
      expect(r.rowCount).toBe(0);
    });
    const n = await asUser(app, userA, (c) => c.query("SELECT count(*)::int n FROM entries WHERE id=$1", [id]));
    expect(n.rows[0].n).toBe(1);
  });

  it("batas ukuran ciphertext (4 KB) dipaksa basis data", async () => {
    await expect(
      asUser(app, userA, (c) =>
        c.query("INSERT INTO entries (id,user_id,occurred_on,ciphertext) VALUES ($1,$2,'2026-11-05',$3)", [
          randomUUID(),
          userA,
          Buffer.alloc(4097),
        ]),
      ),
    ).rejects.toThrow(/entries_ciphertext_size/);
  });
});

describe("skema", () => {
  it("id acak (UUID v4), bukan urut", async () => {
    const r = await app.query("SELECT gen_random_uuid()::text AS a");
    expect(r.rows[0].a[14]).toBe("4");
    const cols = await app.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema='public' AND column_name = 'id' AND table_name IN ('users','sessions','push_subscriptions','entries')`,
    );
    expect(cols.rows).toHaveLength(4);
    for (const c of cols.rows) expect(c.data_type).toBe("uuid");
  });

  it("tidak ada kolom nominal/kategori/catatan/nama/Gemini di sisi server", async () => {
    const r = await app.query(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'
       AND column_name ~* '(amount|amt|nominal|categor|kategori|note|catatan|name|nama|gemini|api_?key|passcode)'`,
    );
    expect(r.rows).toEqual([]);
  });

  it("hanya tabel yang diharapkan (tanpa tabel legacy sebelum Fase 7)", async () => {
    const r = await app.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE '\\_prisma%' ORDER BY 1",
    );
    expect(r.rows.map((x) => x.tablename)).toEqual([
      "entries",
      "invites",
      "push_subscriptions",
      "reminders",
      "sessions",
      "users",
      "vault",
    ]);
  });
});
