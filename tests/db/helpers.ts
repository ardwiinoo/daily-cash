import { randomUUID } from "node:crypto";
import pg from "pg";

export function appPool() {
  return new pg.Pool({ connectionString: process.env.TEST_APP_URL, max: 4 });
}
export function ownerPool() {
  return new pg.Pool({ connectionString: process.env.TEST_MIGRATE_URL, max: 2 });
}

/** Jalankan fn dalam transaksi dengan app.user_id diset (seperti withUser). */
export async function asUser<T>(pool: pg.Pool, userId: string | null, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (userId) await c.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Buat pengguna sintetis lewat role pemilik. */
export async function seedUser(owner: pg.Pool, opts: { tz?: string; disabled?: boolean } = {}) {
  const id = randomUUID();
  await owner.query(
    "INSERT INTO users (id, auth_lookup, auth_hash, tz, disabled) VALUES ($1, $2, 'argon2id$sintetis', $3, $4)",
    [id, Buffer.from(randomUUID().replaceAll("-", ""), "hex"), opts.tz ?? "Asia/Jakarta", opts.disabled ?? false],
  );
  return id;
}

export async function seedEntry(owner: pg.Pool, userId: string, occurredOn: string, cipher = "CIPHER-SINTETIS") {
  const id = randomUUID();
  await owner.query(
    "INSERT INTO entries (id, user_id, occurred_on, ciphertext) VALUES ($1,$2,$3,$4)",
    [id, userId, occurredOn, Buffer.from(cipher)],
  );
  return id;
}
