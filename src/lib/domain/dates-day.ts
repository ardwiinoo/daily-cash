import { todayLocal } from "./dates";

// Dipisah dari dates.ts: hanya Riwayat yang memakai label hari (bundel awal halaman lain tidak perlu memuatnya).
export function formatDayLabel(date: string, now: Date = new Date()): string {
  if (date === todayLocal(now)) return "Hari ini";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date === todayLocal(y)) return "Kemarin";
  const [yy, mm, dd] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short" }).format(new Date(yy, mm - 1, dd));
}
