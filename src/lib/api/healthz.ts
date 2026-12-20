/** Pure `Request -> Response` handler. `ping` throws when the database is unreachable. */
export async function healthz(_req: Request, ping: () => Promise<void>): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  try {
    await ping();
    return Response.json({ status: "ok" }, { status: 200, headers });
  } catch {
    // Never leak the underlying error (it may contain connection details).
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
