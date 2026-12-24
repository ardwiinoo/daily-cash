import { Pool, type PoolClient } from "pg";

let pool: Pool | undefined;

/** Lazily-created pool for the application role. URL comes from the environment only. */
export function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 2000 });
    // An idle client can be dropped by the server (restart, failover). Without a handler that
    // 'error' event would crash the process; the next query simply gets a fresh connection.
    pool.on("error", () => undefined);
  }
  return pool;
}

export async function pingDb(): Promise<void> {
  await getPool().query("select 1");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Run `fn` in a transaction acting as `userId`. The identity is transaction-local
 * (`set_config(..., true)`), so a pooled connection never carries it to the next request.
 * `userId` must come from the server-side session, never from the client.
 */
export async function withUser<T>(
  userId: string,
  fn: (q: Pick<PoolClient, "query">) => Promise<T>,
  pool: Pool = getPool(),
): Promise<T> {
  if (!UUID.test(userId)) throw new Error("invalid user id");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
