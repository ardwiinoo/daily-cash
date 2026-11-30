export async function register() {
  // Penjadwal pengingat hanya di runtime Node (bukan Edge), sekali per proses (PRD 10).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startTicker } = await import("./lib/push/ticker");
    startTicker();
  }
}
