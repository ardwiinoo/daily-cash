/** Same-origin JSON calls. The browser adds the Origin header itself on non-GET requests. */
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; data?: unknown; retryAfter?: number };

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: "network" };
  }
  return toResult<T>(res);
}

/** Turns a fetch Response into an ApiResult (also used by tests that call the handlers directly). */
export async function toResult<T>(res: Response): Promise<ApiResult<T>> {
  if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    data = undefined;
  }
  if (res.ok) return { ok: true, status: res.status, data: data as T };
  const error = typeof data === "object" && data !== null && "error" in data ? String((data as { error: unknown }).error) : "server_error";
  const retry = Number(res.headers.get("retry-after") ?? "0");
  return { ok: false, status: res.status, error, data, retryAfter: retry || undefined };
}

/** A short hint like "HP Android" instead of the full user agent. */
export function deviceLabel(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  if (/iPhone|iPad|iPod/i.test(ua)) return "iPhone atau iPad";
  if (/Android/i.test(ua)) return "HP Android";
  if (/Windows/i.test(ua)) return "Komputer Windows";
  if (/Macintosh|Mac OS/i.test(ua)) return "Mac";
  if (/Linux/i.test(ua)) return "Komputer Linux";
  return "Perangkat";
}
