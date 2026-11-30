export async function register() {
  // Penjadwal pengingat hanya di runtime Node (bukan Edge), sekali per proses (PRD 10).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Pengingat boleh mati, aplikasi tidak: galat apa pun di penjadwal tidak boleh menjatuhkan server.
    try {
      const { startTicker } = await import("./lib/push/ticker");
      startTicker();
    } catch (e) {
      try {
        const { logEvent } = await import("./lib/api/http");
        logEvent("error", { where: "scheduler_start", name: e instanceof Error ? e.name : "unknown" });
      } catch {
        console.error(JSON.stringify({ event: "error", where: "scheduler_start" }));
      }
    }
  }
}
