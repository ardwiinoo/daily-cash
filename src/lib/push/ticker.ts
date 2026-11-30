import { logEvent } from "@/lib/api/http";
import { runTick, prismaDeps } from "./scheduler";
import { pushAvailable } from "./sender";

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

/** Mulai ticker pengingat (satu per proses). Aman dipanggil berulang. Tanpa VAPID atau DB = tidak aktif. */
export function startTicker(intervalMs = 60_000) {
  if (timer) return;
  if (!process.env.DATABASE_URL) return;
  if (!pushAvailable()) {
    logEvent("scheduler_disabled", { reason: "vapid_not_configured" });
    return;
  }
  let deps: ReturnType<typeof prismaDeps>;
  try {
    deps = prismaDeps();
  } catch (e) {
    logEvent("error", { where: "scheduler_start", name: e instanceof Error ? e.name : "unknown" });
    return;
  }
  const tick = async () => {
    if (running) return; // jangan menumpuk bila tick sebelumnya masih berjalan
    running = true;
    try {
      const r = await runTick(new Date(), deps);
      if (r.claimed > 0) logEvent("scheduler_tick", { ...r });
    } catch (e) {
      logEvent("error", { where: "scheduler", name: e instanceof Error ? e.name : "unknown" });
    } finally {
      running = false;
    }
  };
  timer = setInterval(tick, intervalMs);
  timer.unref?.();
  logEvent("scheduler_started");
  void tick(); // setelah restart: yang jatuh tempo dalam jendela 30 menit tetap dikirim (klaim harian mencegah ganda)
}
