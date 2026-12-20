import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { adminUrl, appUrl, TEST_DB } from "./env";

export async function connect(url: string): Promise<Client> {
  const c = new Client({ connectionString: url });
  await c.connect();
  return c;
}

export const appClient = () => connect(appUrl());
export const adminClient = () => connect(adminUrl(TEST_DB));

/** Seed a synthetic user (superuser connection bypasses RLS) and return its id. */
export async function seedUser(admin: Client): Promise<string> {
  const id = randomUUID();
  await admin.query(`insert into users (id, auth_lookup, auth_hash) values ($1, $2, 'h')`, [id, `lookup-${id}`]);
  return id;
}

export async function seedEntry(admin: Client, userId: string, bytes = 8): Promise<string> {
  const id = randomUUID();
  await admin.query(
    `insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-12', $3)`,
    [id, userId, Buffer.alloc(bytes, 1)],
  );
  return id;
}

/** Run fn inside a transaction acting as `userId`, like the app's withUser helper. */
export async function asUser<T>(c: Client, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await c.query("begin");
  try {
    if (userId !== null) await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await fn();
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
