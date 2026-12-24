import { errorResponse } from "./errors";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Every mutating request must carry Origin equal to https://<Host>. Outside production,
 * http://<Host> is also accepted so local tests and `next dev` work on localhost.
 * Returns a 403 response, or null when the request may continue.
 */
export function checkOrigin(req: Request, production = process.env.NODE_ENV === "production"): Response | null {
  if (SAFE.has(req.method.toUpperCase())) return null;
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return errorResponse(403, "bad_origin");
  if (origin === `https://${host}`) return null;
  if (!production && origin === `http://${host}`) return null;
  return errorResponse(403, "bad_origin");
}
