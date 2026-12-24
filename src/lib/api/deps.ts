import { getPool } from "@/lib/db";
import { sharedLimiter } from "@/lib/server/rate-limit";
import type { Deps } from "./common";

/** Production wiring; the route files call this lazily so builds never need DATABASE_URL. */
export function productionDeps(): Deps {
  return {
    pool: getPool(),
    limiter: sharedLimiter(),
    now: () => new Date(),
    production: process.env.NODE_ENV === "production",
    log: console.log,
  };
}
