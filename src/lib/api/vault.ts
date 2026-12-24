import { withUser } from "@/lib/db";
import { isRecord, readJson } from "@/lib/server/body";
import { errorResponse, ok } from "@/lib/server/errors";
import { authenticate, unauthorized, type Deps } from "./common";

export const VAULT_MAX = 65536;
export const MIN_ENVELOPE = 30;

/** Strict base64 (standard alphabet, padded). Returns the decoded bytes or null. */
export function decodeB64(text: unknown): Buffer | null {
  if (typeof text !== "string" || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  return Buffer.from(text, "base64");
}

export async function getVault(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const r = await withUser(a.userId, (q) => q.query("select version, blob, updated_at from vault"), deps.pool);
  const row = r.rows[0];
  if (!row) return errorResponse(404, "not_found");
  return ok({ version: row.version, blob: (row.blob as Buffer).toString("base64"), updated_at: row.updated_at });
}

export async function putVault(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  if (!isRecord(v) || !Number.isInteger(v.expected_version) || (v.expected_version as number) < 0) return errorResponse(400, "bad_request");
  const blob = decodeB64(v.blob);
  if (!blob) return errorResponse(400, "bad_request");
  if (blob.length > VAULT_MAX) return errorResponse(413, "too_large");
  if (blob.length < MIN_ENVELOPE) return errorResponse(400, "bad_request");
  const expected = v.expected_version as number;

  return withUser(
    a.userId,
    async (q) => {
      const written =
        expected === 0
          ? await q.query("insert into vault (user_id, blob, version) values ($1, $2, 1) on conflict (user_id) do nothing returning version", [a.userId, blob])
          : await q.query("update vault set blob = $2, version = version + 1, updated_at = now() where user_id = $1 and version = $3 returning version", [
              a.userId,
              blob,
              expected,
            ]);
      if (written.rowCount) return ok({ version: written.rows[0].version as number });
      const cur = await q.query("select version from vault");
      return errorResponse(409, "version_conflict", { version: cur.rows[0]?.version ?? 0 });
    },
    deps.pool,
  );
}
