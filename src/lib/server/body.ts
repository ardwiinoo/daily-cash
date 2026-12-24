import { errorResponse } from "./errors";

export const MAX_BODY = 100 * 1024;

type Parsed = { ok: true; value: unknown } | { ok: false; res: Response };

/** Size and content type are checked before the body is parsed. */
export async function readJson(req: Request, max = MAX_BODY): Promise<Parsed> {
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!type.startsWith("application/json")) return { ok: false, res: errorResponse(415, "unsupported_media_type") };
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > max) return { ok: false, res: errorResponse(413, "too_large") };
  if (!req.body) return { ok: false, res: errorResponse(400, "bad_request") };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, res: errorResponse(413, "too_large") };
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.length;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, res: errorResponse(400, "bad_request") };
  }
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
