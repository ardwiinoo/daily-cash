import type { Pool } from "pg";
import { withUser } from "@/lib/db";
import { errorResponse } from "@/lib/server/errors";
import { logEvent } from "@/lib/server/log";
import { checkOrigin } from "@/lib/server/origin";
import type { RateLimiter } from "@/lib/server/rate-limit";
import type { Sender, Vapid } from "@/lib/server/push";
import type { Scanner } from "@/lib/server/scan/service";
import { clearCookie, decide, hashToken, readToken } from "@/lib/server/session";

export type Deps = {
  pool: Pool;
  limiter: RateLimiter;
  now: () => Date;
  production: boolean;
  /** Where log lines go. Tests replace it to prove nothing sensitive is written. */
  log: (line: string) => void;
  /** Push settings; undefined means read them from the environment. Tests inject their own. */
  vapid?: Vapid | null;
  /** Sends one push message; undefined means the real sender. Tests inject a fake. */
  sender?: Sender;
  /** Reads receipts; null means the feature is off, undefined means the one from the environment. */
  scanner?: Scanner | null;
};

export type Auth = { userId: string; sessionId: string; tokenHash: Buffer };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (s: string) => UUID.test(s);

/**
 * Identity comes only from the cookie: the token is hashed, find_session resolves it to a user id
 * (idle expiry and disabled accounts are checked in the database), then the absolute cap and the
 * daily renewal are applied under that user's RLS identity.
 */
export async function authenticate(req: Request, deps: Deps): Promise<Auth | null> {
  const token = readToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const found = await deps.pool.query<{ uid: string | null }>("select find_session($1) as uid", [tokenHash]);
  const userId = found.rows[0]?.uid;
  if (!userId) return null;
  return withUser(
    userId,
    async (q) => {
      const r = await q.query<{ id: string; created_at: Date; last_used_at: Date }>(
        "select id, created_at, last_used_at from sessions where token_hash = $1",
        [tokenHash],
      );
      const row = r.rows[0];
      if (!row) return null;
      const now = deps.now();
      const state = decide({ createdAt: row.created_at, lastUsedAt: row.last_used_at }, now);
      if (state === "expired") {
        await q.query("delete from sessions where id = $1", [row.id]);
        return null;
      }
      if (state === "renew") {
        await q.query("update sessions set last_used_at = $2, expires_at = $2::timestamptz + interval '30 days' where id = $1", [row.id, now]);
      }
      return { userId, sessionId: row.id, tokenHash };
    },
    deps.pool,
  );
}

export const unauthorized = () => errorResponse(401, "unauthorized", {}, { "set-cookie": clearCookie() });

type Handler = (req: Request, deps: Deps) => Promise<Response>;

/** Origin check, timing, one log line, and a generic 500 that never carries error details. */
export function handle(event: string, fn: Handler, deps: () => Deps): (req: Request) => Promise<Response> {
  return async (req) => {
    const d = deps();
    const t0 = performance.now();
    let res: Response;
    try {
      res = checkOrigin(req, d.production) ?? (await fn(req, d));
    } catch {
      res = errorResponse(500, "server_error");
    }
    logEvent(event, res.status, performance.now() - t0, d.log);
    return res;
  };
}
