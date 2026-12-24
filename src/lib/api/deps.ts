import { getPool } from "@/lib/db";
import { sharedLimiter } from "@/lib/server/rate-limit";
import { isProduction } from "@/lib/server/env";
import type { Deps } from "./common";

/** Production wiring; the route files call this lazily so builds never need DATABASE_URL. */
export function productionDeps(): Deps {
  return {
    pool: getPool(),
    limiter: sharedLimiter(),
    now: () => new Date(),
    production: isProduction(),
    log: console.log,
  };
}
