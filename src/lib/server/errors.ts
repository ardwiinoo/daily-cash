/** Every error body is {"error":"<code>"}: no stack, SQL text, or database message. */
export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "bad_origin"
  | "login_failed"
  | "signup_failed"
  | "version_conflict"
  | "conflict"
  | "limit_reached"
  | "bad_request"
  | "not_found"
  | "too_large"
  | "unsupported_media_type"
  | "rate_limited"
  | "unavailable"
  | "scan_quota_global"
  | "scan_quota_user"
  | "scan_busy"
  | "scan_unreadable"
  | "server_error";

const NO_STORE = { "cache-control": "no-store" };

export function errorResponse(status: number, error: ErrorCode, extra: Record<string, unknown> = {}, headers: HeadersInit = {}): Response {
  return Response.json({ error, ...extra }, { status, headers: { ...NO_STORE, ...headers } });
}

export function ok(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function noContent(headers: HeadersInit = {}): Response {
  return new Response(null, { status: 204, headers: { ...NO_STORE, ...headers } });
}
