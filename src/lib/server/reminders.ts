import type { Pool } from "pg";
import { allowedEndpoint } from "@/lib/domain/reminders";
import { reminderPayload, type Sender } from "./push";

export type RunResult = { users: number; sent: number; dropped: number; failed: number };

type Claimed = { o_user_id: string; o_sub_id: string; o_endpoint: string; o_p256dh: string; o_auth: string };

/**
 * One scheduler tick. The database claims the due reminders (once per local day, atomically) and returns the
 * devices; each is sent the fixed payload. 404/410 delete the subscription, other failures keep it.
 * Nothing sensitive is returned or logged: only counts.
 */
export async function runDueReminders(pool: Pool, now: Date, send: Sender): Promise<RunResult> {
  const r = await pool.query<Claimed>("select * from claim_due_reminders($1)", [now]);
  const payload = reminderPayload();
  const result: RunResult = { users: new Set(r.rows.map((x) => x.o_user_id)).size, sent: 0, dropped: 0, failed: 0 };
  for (const row of r.rows) {
    const status = allowedEndpoint(row.o_endpoint) ? (await send({ endpoint: row.o_endpoint, p256dh: row.o_p256dh, auth: row.o_auth }, payload)).status : 410;
    if (status >= 200 && status < 300) {
      result.sent++;
      await pool.query("select push_ok($1)", [row.o_sub_id]);
    } else if (status === 404 || status === 410) {
      result.dropped++;
      await pool.query("select drop_push($1)", [row.o_sub_id]);
    } else result.failed++;
  }
  return result;
}
