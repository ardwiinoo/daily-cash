import { randomBytes } from "node:crypto";
import { withUser } from "@/lib/db";
import { errorResponse, ok } from "@/lib/server/errors";
import { sha256hex } from "./auth";
import { authenticate, unauthorized, type Deps } from "./common";

const forbidden = (e: unknown) => (e as { code?: string }).code === "42501";

/** Owner only (checked again inside the SECURITY DEFINER function). The token is shown once. */
export async function createInvite(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const token = randomBytes(32).toString("base64url");
  try {
    const r = await withUser(a.userId, (q) => q.query<{ exp: Date }>("select create_invite($1) as exp", [sha256hex(token)]), deps.pool);
    return ok({ token, expires_at: r.rows[0].exp }, 201);
  } catch (e) {
    if (forbidden(e)) return errorResponse(403, "forbidden");
    throw e;
  }
}

export async function listInvites(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  try {
    const r = await withUser(a.userId, (q) => q.query("select * from list_invites()"), deps.pool);
    return ok({ invites: r.rows });
  } catch (e) {
    if (forbidden(e)) return errorResponse(403, "forbidden");
    throw e;
  }
}
