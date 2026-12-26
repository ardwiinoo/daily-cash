import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, appClient, asUser, seedUser } from "./helpers";

let admin: Client, app: Client, u: string;

beforeAll(async () => {
  admin = await adminClient();
  app = await appClient();
  u = await seedUser(admin);
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

describe("Database stores only ciphertext and minimum metadata", () => {
  it("Bentuk tabel entries: has exactly the allowed columns", async () => {
    const r = await admin.query(
      `select column_name, data_type from information_schema.columns where table_name = 'entries' order by column_name`,
    );
    expect(r.rows.map((c) => c.column_name).sort()).toEqual(
      ["ciphertext", "created_at", "id", "key_version", "occurred_on", "updated_at", "user_id"].sort(),
    );
    expect(r.rows.find((c) => c.column_name === "ciphertext")?.data_type).toBe("bytea");
  });

  it("ciphertext limit is 4 KB", async () => {
    const ok = Buffer.alloc(4096, 1);
    await admin.query(`insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-12', $3)`, [randomUUID(), u, ok]);
    await expect(
      admin.query(`insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-12', $3)`, [randomUUID(), u, Buffer.alloc(4097, 1)]),
    ).rejects.toThrow(/entries_ciphertext_size/);
  });

  it("Batas ukuran vault: 65,537 bytes is rejected, 65,536 accepted", async () => {
    await admin.query(`insert into vault (user_id, blob) values ($1, $2)`, [u, Buffer.alloc(65536, 1)]);
    await expect(admin.query(`update vault set blob = $2 where user_id = $1`, [u, Buffer.alloc(65537, 1)])).rejects.toThrow(/vault_blob_size/);
  });

  it("has no legacy_* tables and no readable content columns anywhere", async () => {
    const t = await admin.query(`select table_name from information_schema.tables where table_schema = 'public'`);
    expect(t.rows.map((r) => r.table_name).filter((n) => n.startsWith("legacy_"))).toEqual([]);
    const cols = await admin.query(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name <> '_prisma_migrations'`,
    );
    const banned = ["amount", "amt", "category", "cat", "note", "name", "subs", "subscription"];
    for (const c of cols.rows.map((r) => r.column_name)) expect(banned).not.toContain(c);
  });

  it("creates exactly the known server tables", async () => {
    const t = await admin.query(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name <> '_prisma_migrations' order by 1`,
    );
    expect(t.rows.map((r) => r.table_name)).toEqual(
      ["entries", "invites", "push_subscriptions", "reminders", "scan_usage_day", "scan_usage_user", "sessions", "users", "vault"],
    );
  });
});

describe("find_session (narrow SECURITY DEFINER lookup)", () => {
  const hash = Buffer.from("a".repeat(32));
  it("resolves an active session without an identity", async () => {
    await admin.query(`insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 day')`, [u, hash]);
    const r = await asUser(app, null, async () => (await app.query("select find_session($1) as id", [hash])).rows[0].id);
    expect(r).toBe(u);
  });
  it("returns null for unknown, expired, and disabled-user sessions", async () => {
    const none = await app.query("select find_session($1) as id", [Buffer.from("z".repeat(32))]);
    expect(none.rows[0].id).toBeNull();
    const exp = Buffer.from("e".repeat(32));
    await admin.query(`insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() - interval '1 second')`, [u, exp]);
    expect((await app.query("select find_session($1) as id", [exp])).rows[0].id).toBeNull();
    const u2 = await seedUser(admin);
    const h2 = Buffer.from("d".repeat(32));
    await admin.query(`insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 day')`, [u2, h2]);
    await admin.query(`update users set disabled = true where id = $1`, [u2]);
    expect((await app.query("select find_session($1) as id", [h2])).rows[0].id).toBeNull();
  });
  it("does not let the app role read other users' sessions directly", async () => {
    const rows = await asUser(app, randomUUID(), async () => (await app.query("select * from sessions")).rowCount);
    expect(rows).toBe(0);
  });
  it("is not executable by PUBLIC", async () => {
    const r = await admin.query(`select has_function_privilege('public', 'find_session(bytea)', 'execute') as x`);
    expect(r.rows[0].x).toBe(false);
  });
});
