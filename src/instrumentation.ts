/** Runs once per server process (Node runtime only): checks the scan models, and starts the reminder timer when VAPID is configured. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { sharedScanner } = await import("./lib/server/scan/service");
  void sharedScanner()?.models.refresh(); // not awaited: a slow provider must not delay the start
  if (process.env.KAS_NO_SCHEDULER === "1") return;
  const { startScheduler } = await import("./lib/server/scheduler");
  startScheduler();
}
