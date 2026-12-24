import { withUser } from "@/lib/db";
import { isRecord, readJson } from "@/lib/server/body";
import { errorResponse, noContent, ok } from "@/lib/server/errors";
import { authenticate, unauthorized, type Deps } from "./common";
import { decodeB64, MIN_ENVELOPE } from "./vault";

export const ENTRY_MAX = 4096;
export const ENTRIES_PER_ACCOUNT = 50_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isEntryId = (s: string) => ID.test(s);

/** A real calendar date between 2000-01-01 and 2100-12-31. */
export function validDate(s: unknown): s is string {
  if (typeof s !== "string" || !DATE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (y < 2000 || y > 2100) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export async function putEntry(req: Request, deps: Deps, id: string): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  if (!isEntryId(id)) return errorResponse(400, "bad_request");
  const body = await readJson(req);
  if (!body.ok) return body.res;
  const v = body.value;
  if (!isRecord(v) || !validDate(v.occurred_on)) return errorResponse(400, "bad_request");
  if (!Number.isInteger(v.key_version) || (v.key_version as number) < 1 || (v.key_version as number) > 2_147_483_647) return errorResponse(400, "bad_request");
  const ct = decodeB64(v.ciphertext);
  if (!ct) return errorResponse(400, "bad_request");
  if (ct.length > ENTRY_MAX) return errorResponse(413, "too_large");
  if (ct.length < MIN_ENVELOPE) return errorResponse(400, "bad_request");

  try {
    return await withUser(
      a.userId,
      async (q) => {
        // One writer per account at a time, so the 50,000 count cannot be raced past.
        await q.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [a.userId]);
        const exists = await q.query("select 1 from entries where id = $1", [id]);
        if (exists.rowCount) {
          await q.query("update entries set occurred_on = $2, ciphertext = $3, key_version = $4, updated_at = now() where id = $1", [
            id,
            v.occurred_on,
            ct,
            v.key_version,
          ]);
          return ok({ id }, 200);
        }
        const n = await q.query<{ n: string }>("select count(*) as n from entries");
        if (Number(n.rows[0].n) >= ENTRIES_PER_ACCOUNT) return errorResponse(409, "limit_reached");
        await q.query("insert into entries (id, user_id, occurred_on, ciphertext, key_version) values ($1, $2, $3, $4, $5)", [
          id,
          a.userId,
          v.occurred_on,
          ct,
          v.key_version,
        ]);
        return ok({ id }, 201);
      },
      deps.pool,
    );
  } catch (e) {
    // The id exists for another account (RLS hides that row). Reveal nothing beyond "taken".
    if ((e as { code?: string }).code === "23505") return errorResponse(409, "conflict");
    throw e;
  }
}

export async function deleteEntry(req: Request, deps: Deps, id: string): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  if (!isEntryId(id)) return errorResponse(400, "bad_request");
  await withUser(a.userId, (q) => q.query("delete from entries where id = $1", [id]), deps.pool);
  return noContent();
}

function encodeCursor(date: string, id: string): string {
  return Buffer.from(JSON.stringify([date, id])).toString("base64url");
}
function decodeCursor(c: string): [string, string] | null {
  try {
    const p = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    return Array.isArray(p) && validDate(p[0]) && typeof p[1] === "string" && isEntryId(p[1]) ? [p[0], p[1]] : null;
  } catch {
    return null;
  }
}

export async function listEntries(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if ((from !== null && !validDate(from)) || (to !== null && !validDate(to))) return errorResponse(400, "bad_request");
  const rawLimit = Number(url.searchParams.get("limit") ?? "200");
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 200;
  const cur = url.searchParams.get("cursor");
  const cursor = cur ? decodeCursor(cur) : null;
  if (cur && !cursor) return errorResponse(400, "bad_request");

  const rows = await withUser(
    a.userId,
    async (q) =>
      (
        await q.query(
          `select id, to_char(occurred_on, 'YYYY-MM-DD') as occurred_on, ciphertext, key_version, updated_at
             from entries
            where ($1::date is null or occurred_on >= $1::date)
              and ($2::date is null or occurred_on <= $2::date)
              and ($3::date is null or (occurred_on, id) > ($3::date, $4::uuid))
            order by occurred_on, id
            limit $5`,
          [from, to, cursor?.[0] ?? null, cursor?.[1] ?? null, limit + 1],
        )
      ).rows,
    deps.pool,
  );
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return ok({
    items: page.map((r) => ({
      id: r.id,
      occurred_on: r.occurred_on,
      ciphertext: (r.ciphertext as Buffer).toString("base64"),
      key_version: r.key_version,
      updated_at: r.updated_at,
    })),
    next_cursor: rows.length > limit && last ? encodeCursor(last.occurred_on, last.id) : null,
  });
}
