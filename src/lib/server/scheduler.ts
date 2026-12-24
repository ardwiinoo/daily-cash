import { getPool } from "@/lib/db";
import { realSender, vapidFromEnv } from "./push";
import { runDueReminders } from "./reminders";

let timer: ReturnType<typeof setInterval> | undefined;
let busy = false;

/** One tick a minute. Logs counts only. A tick that is still running makes the next one wait. */
export function startScheduler(): void {
  const vapid = vapidFromEnv();
  if (timer || !vapid) return;
  const send = realSender(vapid);
  timer = setInterval(() => {
    if (busy) return;
    busy = true;
    runDueReminders(getPool(), new Date(), send)
      .then((r) => {
        if (r.sent + r.dropped + r.failed > 0) console.log(JSON.stringify({ event: "reminders.tick", ...r }));
      })
      .catch(() => console.log(JSON.stringify({ event: "reminders.tick", error: true })))
      .finally(() => {
        busy = false;
      });
  }, 60_000);
  timer.unref();
}
