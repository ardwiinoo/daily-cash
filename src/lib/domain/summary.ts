import type { Category, PastelName } from "./categories";
import { addMonths, daysInMonth, monthKeyOf, todayLocal } from "./dates";
import type { Entry } from "./history";

// Ringkasan dan chart (PRD 8.5). Semua dihitung di perangkat dari entri yang sudah didekripsi.
// Murni: tidak membaca jam sendiri; "sekarang" selalu diberikan pemanggil.

export type Slice = {
  /** id kategori; kategori gabungan memakai "__lainnya" */
  id: string;
  nama: string;
  warna: PastelName;
  amt: number;
  /** persen bulat; jumlah semua irisan = 100 (metode sisa terbesar) */
  pct: number;
};

export const OTHER_ID = "__lainnya";
export const TOP_N = 5;

/** Persen bulat yang jumlahnya tepat 100 (metode sisa terbesar). Total 0 -> semua 0. */
export function roundPercents(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  return floors;
}

export function totalsByType(entries: Entry[]): { in: number; out: number; saldo: number } {
  let i = 0;
  let o = 0;
  for (const e of entries) {
    if (e.type === "in") i += e.amt;
    else o += e.amt;
  }
  return { in: i, out: o, saldo: i - o };
}

/** Pengeluaran per kategori: 5 teratas + "Lainnya" (sisa digabung). Urut turun, seri diurutkan nama agar stabil. */
export function expenseByCategory(entries: Entry[], categories: Category[]): { slices: Slice[]; total: number } {
  const sums = new Map<string, number>();
  for (const e of entries) if (e.type === "out") sums.set(e.cat, (sums.get(e.cat) ?? 0) + e.amt);
  const rows = [...sums.entries()].map(([id, amt]) => {
    const c = categories.find((x) => x.id === id);
    return { id, nama: c?.nama ?? "Tanpa kategori", warna: (c?.warna ?? "lavender") as PastelName, amt };
  });
  rows.sort((a, b) => b.amt - a.amt || a.nama.localeCompare(b.nama, "id"));
  const total = rows.reduce((a, r) => a + r.amt, 0);
  const top = rows.slice(0, TOP_N);
  const rest = rows.slice(TOP_N);
  const merged = rest.length > 0 ? [...top, { id: OTHER_ID, nama: "Kategori lain", warna: "lavender" as PastelName, amt: rest.reduce((a, r) => a + r.amt, 0) }] : top;
  const pcts = roundPercents(merged.map((r) => r.amt));
  return { slices: merged.map((r, i) => ({ ...r, pct: pcts[i] })), total };
}

/** Kalimat "paling boros" dari data nyata; null bila belum ada pengeluaran (kalimatnya hilang). */
export function biggestSpend(entries: Entry[], categories: Category[]): { nama: string; amt: number; pct: number } | null {
  const sums = new Map<string, number>();
  let total = 0;
  for (const e of entries) {
    if (e.type !== "out") continue;
    sums.set(e.cat, (sums.get(e.cat) ?? 0) + e.amt);
    total += e.amt;
  }
  if (total <= 0) return null;
  const [id, amt] = [...sums.entries()].sort((a, b) => b[1] - a[1])[0];
  return { nama: categories.find((c) => c.id === id)?.nama ?? "Tanpa kategori", amt, pct: Math.round((amt / total) * 100) };
}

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
    const t = totalsByType(byMonth[month] ?? []);
    return { month, in: t.in, out: t.out };
  });
}

// ---------------------------------------------------------------------------
// Target bulanan, jatah harian, perkiraan akhir bulan, peringatan (PRD 8.6)
// ---------------------------------------------------------------------------

export const FORECAST_FROM_DAY = 5;

export type TargetStatus = {
  target: number;
  spent: number;
  /** 0..n (bisa > 1 bila terlewati) */
  ratio: number;
  /** sisa = target - terpakai (negatif bila terlewati) */
  remaining: number;
  over: boolean;
  /** sisa hari termasuk hari ini; 0 untuk bulan yang sudah lewat */
  daysLeft: number;
  /** (target - terpakai) / sisa hari, tidak negatif; null bila tak relevan (bulan lewat/depan) */
  dailyAllowance: number | null;
  /** terpakai sampai hari ini / hari berjalan x hari dalam bulan; null sebelum hari ke-5 atau bukan bulan berjalan */
  forecast: number | null;
  forecastOver: boolean;
};

/** Target <= 0 atau tidak diset = tidak ada target (null). */
export function targetStatus(target: number | undefined, spent: number, month: string, now: Date): TargetStatus | null {
  if (!target || target <= 0) return null;
  const cur = monthKeyOf(todayLocal(now));
  const n = daysInMonth(month);
  const isCurrent = month === cur;
  const daysLeft = isCurrent ? n - now.getDate() + 1 : 0;
  const remaining = target - spent;
  const day = now.getDate();
  const forecast = isCurrent && day >= FORECAST_FROM_DAY ? Math.round((spent / day) * n) : null;
  return {
    target,
    spent,
    ratio: spent / target,
    remaining,
    over: spent > target,
    daysLeft,
    dailyAllowance: isCurrent ? Math.max(0, Math.floor(Math.max(0, remaining) / Math.max(1, daysLeft))) : null,
    forecast,
    forecastOver: forecast !== null && forecast > target,
  };
}

/** Penanda peringatan yang sudah ditampilkan: bulan -> daftar kunci ("80", "100", "fc"; kategori: "c:<id>:80"). */
export type AlertsShown = Record<string, string[]>;

export type AlertResult = { messages: string[]; mark: string[] };

/**
 * Peringatan di dalam aplikasi (PRD 8.6), sekali per ambang per bulan. Nada lembut, tanpa menghakimi.
 * - 80%: "Hampir sampai target: sisa Rp X"
 * - 100%: "Target terlewati Rp X"
 * - perkiraan akhir bulan melampaui target: satu catatan lembut
 * Bila satu simpan melompati kedua ambang, hanya yang lebih tinggi ditampilkan (keduanya ditandai).
 */
export function evaluateAlerts(args: { scope: string; label?: string; status: TargetStatus | null; shown: string[]; fmt: (n: number) => string }): AlertResult {
  const { scope, label, status, shown, fmt } = args;
  const out: AlertResult = { messages: [], mark: [] };
  if (!status) return out;
  const key = (k: string) => (scope === "total" ? k : `c:${scope}:${k}`);
  const prefix = label ? `${label}: ` : "";
  const has = (k: string) => shown.includes(key(k));
  const reached100 = status.spent >= status.target;
  const reached80 = status.ratio >= 0.8;

  if (reached100 && !has("100")) {
    const over = status.spent - status.target;
    out.messages.push(over > 0 ? `${prefix}Target terlewati ${fmt(over)}` : `${prefix}Pengeluaran tepat di target`);
    out.mark.push(key("100"));
    if (!has("80")) out.mark.push(key("80")); // melompati dua ambang sekaligus: tampilkan yang tertinggi saja
  } else if (reached80 && !reached100 && !has("80")) {
    out.messages.push(`${prefix}Hampir sampai target: sisa ${fmt(status.remaining)}`);
    out.mark.push(key("80"));
  }
  if (scope === "total" && status.forecastOver && !has("fc") && out.messages.length === 0) {
    out.messages.push(`Dengan laju sekarang, pengeluaran bulan ini bisa mencapai ${fmt(status.forecast ?? 0)}, sedikit di atas target. Masih ada waktu untuk menyesuaikan.`);
    out.mark.push(key("fc"));
  }
  return out;
}

/** Tambahkan penanda ke vault untuk bulan tertentu dan buang bulan yang sudah lama (simpan 4 bulan terakhir). */
export function markAlerts(shown: AlertsShown, month: string, keys: string[]): AlertsShown {
  if (keys.length === 0) return shown;
  const next: AlertsShown = { ...shown, [month]: [...new Set([...(shown[month] ?? []), ...keys])] };
  const keep = new Set(Array.from({ length: 4 }, (_, i) => addMonths(month, -i)));
  for (const m of Object.keys(next)) if (!keep.has(m)) delete next[m];
  return next;
}
