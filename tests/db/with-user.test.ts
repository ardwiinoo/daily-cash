import { Pool } from "pg";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "../../src/lib/db";
import { appUrl } from "./env";
import { adminClient, seedEntry, seedUser } from "./helpers";

let admin: Client, pool: Pool, a: string, b: string;

beforeAll(async () => {
  admin = await adminClient();
  pool = new Pool({ connectionString: appUrl(), max: 1 }); // one connection: forces reuse
  a = await seedUser(admin);
  b = await seedUser(admin);
  await seedEntry(admin, a);
  await seedEntry(admin, b);
});
afterAll(async () => {
  await pool.end();
  await admin.end();
});

describe("Cross-user isolation with RLS (withUser helper)", () => {
  it("scopes reads to the acting user", async () => {
    const rows = await withUser(a, async (q) => (await q.query("select user_id from entries")).rows, pool);
    expect(rows.map((r) => r.user_id)).toEqual([a]);
  });
  it("does not leak identity to the next transaction on the reused connection", async () => {
    await withUser(a, async () => undefined, pool);
    const c = await pool.connect();
    try {
      expect((await c.query("select 1 from entries")).rowCount).toBe(0);
    } finally {
      c.release();
    }
  });
  it("rolls back on error and still releases the connection", async () => {
    await expect(withUser(a, async () => { throw new Error("boom"); }, pool)).rejects.toThrow("boom");
    const rows = await withUser(b, async (q) => (await q.query("select 1 from entries")).rowCount, pool);
    expect(rows).toBe(1);
  });
  it("rejects a non-uuid identity before touching the database", async () => {
    await expect(withUser("' or 1=1 --", async () => undefined, pool)).rejects.toThrow("invalid user id");
  });
});
