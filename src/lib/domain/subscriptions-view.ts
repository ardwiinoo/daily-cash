import { chargeDate, type Subscription } from "./subscriptions";

// Helper tampilan halaman Langganan (dipisah dari subscriptions.ts agar bundel awal tidak memuatnya).
const pad = (n: number) => String(n).padStart(2, "0");

/** Tagihan berikutnya (>= hari ini) untuk langganan aktif, atau null. */
export function nextCharge(s: Subscription, today: string): string | null {
  if (s.status !== "active") return null;
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  for (let i = 0; i < 14; i++) {
    const key = `${y}-${pad(m)}`;
    const date = chargeDate(s, key);
    if (date && date >= today && date >= s.start) return date;
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return null;
}

/** Selisih hari kalender antara dua tanggal YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  const t = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(to) - t(from)) / 86_400_000);
}

/** Setara per bulan (tahunan dibagi 12, dibulatkan). */
export const perMonth = (s: Subscription): number => (s.cycle === "yearly" ? Math.round(s.amt / 12) : s.amt);
