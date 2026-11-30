import { addMonths, daysInMonth, monthKeyOf, todayLocal } from "./dates";
import type { Entry } from "./history";

// Deret untuk chart batang (harian dan 6 bulan). Murni; "sekarang" selalu diberikan pemanggil.

export type DayBar = { day: number; date: string; amt: number; future: boolean };

/** Pengeluaran per hari dalam satu bulan. Hari setelah "sekarang" di bulan berjalan ditandai future. */
export function dailyExpenses(entries: Entry[], month: string, now: Date): { days: DayBar[]; total: number; average: number; elapsed: number } {
  const n = daysInMonth(month);
  const today = todayLocal(now);
  const sums = new Array<number>(n).fill(0);
  for (const e of entries) {
    if (e.type === "out" && monthKeyOf(e.occurredOn) === month) sums[Number(e.occurredOn.slice(8, 10)) - 1] += e.amt;
  }
  const days: DayBar[] = sums.map((amt, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    return { day: i + 1, date, amt, future: date > today };
  });
  const elapsed = elapsedDays(month, now);
  const total = sums.reduce((a, b) => a + b, 0);
  return { days, total, elapsed, average: elapsed > 0 ? Math.round(total / elapsed) : 0 };
}

/** Jumlah hari yang sudah berjalan di bulan itu (termasuk hari ini). Bulan lalu = semua hari; bulan depan = 0. */
export function elapsedDays(month: string, now: Date): number {
  const cur = monthKeyOf(todayLocal(now));
  if (month < cur) return daysInMonth(month);
  if (month > cur) return 0;
  return now.getDate();
}

export type MonthPair = { month: string; in: number; out: number };

/** Pemasukan vs pengeluaran untuk N bulan terakhir (bulan terakhir = `endMonth`), urut dari terlama. */
export function monthlyComparison(byMonth: Record<string, Entry[]>, endMonth: string, count = 6): MonthPair[] {
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(endMonth, i - (count - 1));
    let totalIn = 0;
    let totalOut = 0;
    for (const e of byMonth[month] ?? []) {
      if (e.type === "in") totalIn += e.amt;
      else totalOut += e.amt;
    }
    return { month, in: totalIn, out: totalOut };
  });
}

