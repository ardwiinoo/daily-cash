import { withUser } from "@/lib/db";
import { localParts } from "@/lib/domain/reminders";
import { MAX_IMAGE_BYTES, type Quota, type ScanResult } from "@/lib/domain/scan";
import { readBytes } from "@/lib/server/body";
import { errorResponse, ok } from "@/lib/server/errors";
import { LIMITS } from "@/lib/server/rate-limit";
import { imageType } from "@/lib/server/scan/image";
import { sharedScanner, type Scanner } from "@/lib/server/scan/service";
import { authenticate, unauthorized, type Deps } from "./common";

const scannerOf = (deps: Deps) => (deps.scanner === undefined ? sharedScanner() : deps.scanner);

async function quotaOf(userId: string, deps: Deps, s: Scanner): Promise<Quota> {
  const r = await withUser(userId, (q) => q.query<{ o_used: number; o_user_used: number; o_resets_at: Date }>("select * from scan_quota($1)", [deps.now()]), deps.pool);
  const row = r.rows[0];
  return { used: row.o_used, cap: s.settings.cap, user_used: row.o_user_used, user_cap: s.settings.userCap, resets_at: row.o_resets_at.toISOString() };
}

export async function getScanQuota(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const s = scannerOf(deps);
  return s ? ok(await quotaOf(a.userId, deps, s)) : errorResponse(503, "unavailable");
}

/**
 * Reads one receipt photo. The only place where the server sees something readable from a user: it stays in memory
 * for this request and is never stored or logged. The scan is taken from the quota last, so a refusal costs nothing.
 */
export async function postScan(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const s = scannerOf(deps);
  if (!s) return errorResponse(503, "unavailable");
  const hit = deps.limiter.hit("scan", a.userId, LIMITS.scanUser.max, LIMITS.scanUser.windowMs);
  if (!hit.allowed) return errorResponse(429, "rate_limited", {}, { "retry-after": String(hit.retryAfter) });

  const res = await s.inSlot(async () => {
    const body = await readBytes(req, MAX_IMAGE_BYTES);
    if (!body.ok) return body.res;
    const mime = imageType(body.bytes);
    if (!mime) return errorResponse(415, "unsupported_media_type");
    void s.models.refresh();
    if (!s.available()) return errorResponse(503, "scan_busy");

    const taken = await withUser(
      a.userId,
      (q) => q.query<{ o_result: string; o_day: string }>("select o_result, o_day::text as o_day from scan_take($1, $2, $3)", [deps.now(), s.settings.cap, s.settings.userCap]),
      deps.pool,
    );
    const { o_result, o_day } = taken.rows[0];
    if (o_result !== "ok") return errorResponse(429, o_result === "global" ? "scan_quota_global" : "scan_quota_user");

    const refund = () => withUser(a.userId, (q) => q.query("select scan_refund($1::date)", [o_day]), deps.pool);
    let out;
    try {
      out = await s.read({ bytes: body.bytes, mime }, localParts(deps.now(), "Asia/Jakarta").date, req.signal);
    } catch (e) {
      await refund();
      throw e;
    }
    if (out.kind === "failed") {
      await refund();
      return errorResponse(503, "scan_busy");
    }
    if (out.kind !== "read") return errorResponse(422, "scan_unreadable");
    return ok({ ...out.value, quota: await quotaOf(a.userId, deps, s) } satisfies ScanResult);
  });
  return res ?? errorResponse(503, "scan_busy");
}
