import { withUser } from "@/lib/db";
import { isRecord, readJson } from "@/lib/server/body";
import { errorResponse, noContent } from "@/lib/server/errors";
import { clearCookie } from "@/lib/server/session";
import { authenticate, unauthorized, type Deps } from "./common";

async function confirmed(req: Request): Promise<Response | null> {
  const body = await readJson(req);
  if (!body.ok) return body.res;
  if (!isRecord(body.value) || body.value.confirm !== "HAPUS") return errorResponse(400, "bad_request");
  return null;
}

/** "Hapus semua data": entries and vault go, the account and sessions stay. */
export async function deleteData(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const bad = await confirmed(req);
  if (bad) return bad;
  await withUser(
    a.userId,
    async (q) => {
      await q.query("delete from entries");
      await q.query("delete from vault");
      await q.query("delete from push_subscriptions");
      await q.query("update reminders set enabled = false, last_sent_on = null");
    },
    deps.pool,
  );
  return noContent();
}

export async function deleteAccount(req: Request, deps: Deps): Promise<Response> {
  const a = await authenticate(req, deps);
  if (!a) return unauthorized();
  const bad = await confirmed(req);
  if (bad) return bad;
  await withUser(a.userId, (q) => q.query("select delete_my_account()"), deps.pool);
  return noContent({ "set-cookie": clearCookie() });
}
