import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, appClient, asUser, seedEntry, seedUser } from "./helpers";

let admin: Client, app: Client;
let a: string, b: string, entryA: string, entryB: string;

beforeAll(async () => {
  admin = await adminClient();
  app = await appClient();
  a = await seedUser(admin);
  b = await seedUser(admin);
  entryA = await seedEntry(admin, a);
  entryB = await seedEntry(admin, b);
  for (const u of [a, b]) {
    await admin.query(`insert into vault (user_id, blob) values ($1, $2)`, [u, Buffer.alloc(4, 1)]);
    await admin.query(`insert into reminders (user_id) values ($1)`, [u]);
    await admin.query(
      `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'p', 'a')`,
      [u, `https://push.invalid/${u}`],
    );
  }
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

const TABLES = ["entries", "vault", "reminders", "push_subscriptions"] as const;

describe("Cross-user isolation with RLS", () => {
  it("Pengguna tidak melihat baris pengguna lain: only A's rows are visible", async () => {
    const rows = await asUser(app, a, async () => (await app.query("select id, user_id from entries")).rows);
    expect(rows.map((r) => r.id)).toEqual([entryA]);
    for (const t of TABLES) {
      const r = await asUser(app, a, async () => (await app.query(`select user_id from ${t}`)).rows);
      expect(r.length).toBe(1);
      expect(r[0].user_id).toBe(a);
    }
    expect(entryB).not.toBe(entryA);
  });

  it("Tanpa identitas: no identity returns zero rows and rejects writes", async () => {
    for (const t of TABLES) {
      const noSetting = await asUser(app, null, async () => (await app.query(`select 1 from ${t}`)).rowCount);
      expect(noSetting).toBe(0);
      const empty = await asUser(app, "", async () => (await app.query(`select 1 from ${t}`)).rowCount);
      expect(empty).toBe(0);
    }
    await expect(
      asUser(app, null, () =>
        app.query(`insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-12', $3)`, [
          randomUUID(),
          a,
          Buffer.alloc(1),
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("Koneksi dipakai ulang: a reused connection does not leak A's rows", async () => {
    const first = await asUser(app, a, async () => (await app.query("select 1 from entries")).rowCount);
    expect(first).toBe(1);
    const second = await asUser(app, null, async () => (await app.query("select 1 from entries")).rowCount);
    expect(second).toBe(0);
    // Outside any transaction nothing is set either.
    expect((await app.query("select 1 from entries")).rowCount).toBe(0);
  });

  it("Penulisan atas nama pengguna lain: inserting a row for B as A is rejected", async () => {
    await expect(
      asUser(app, a, () =>
        app.query(`insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-12', $3)`, [
          randomUUID(),
          b,
          Buffer.alloc(1),
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("A cannot update or delete B's rows", async () => {
    const upd = await asUser(app, a, () => app.query(`update entries set key_version = 9 where id = $1`, [entryB]));
    expect(upd.rowCount).toBe(0);
    const del = await asUser(app, a, () => app.query(`delete from entries where id = $1`, [entryB]));
    expect(del.rowCount).toBe(0);
  });

  it("users can only see themselves; invites are invisible to the app role", async () => {
    const users = await asUser(app, a, async () => (await app.query("select id from users")).rows);
    expect(users.map((r) => r.id)).toEqual([a]);
    await admin.query(`insert into invites (token_hash, expires_at) values ('x', now() + interval '1 day')`);
    await expect(asUser(app, a, () => app.query("select * from invites"))).rejects.toThrow(/permission denied/);
  });
});

describe("Application role hardening", () => {
  it("is not superuser and has no BYPASSRLS", async () => {
    const r = await admin.query(`select rolsuper, rolbypassrls from pg_roles where rolname = 'kas_app'`);
    expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });
  it("every table has FORCE RLS and at least one policy except invites", async () => {
    const t = await admin.query(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity,
              (select count(*) from pg_policies p where p.tablename = c.relname)::int as policies
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relname <> '_prisma_migrations'`,
    );
    expect(t.rowCount).toBe(9);
    for (const row of t.rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
      if (row.relname !== "invites") expect(row.policies).toBeGreaterThan(0);
    }
    const names = await admin.query(`select policyname, qual from pg_policies where policyname like '%\\_own'`);
    for (const p of names.rows) expect(p.qual).toContain("NULLIF(current_setting('app.user_id'::text, true), ''::text)");
  });
});
