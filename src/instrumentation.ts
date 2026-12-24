/** Starts the reminder timer once per server process (Node runtime only, and only when VAPID is configured). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.KAS_NO_SCHEDULER === "1") return;
  const { startScheduler } = await import("./lib/server/scheduler");
  startScheduler();
}
