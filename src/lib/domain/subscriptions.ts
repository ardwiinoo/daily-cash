import { daysInMonth } from "./dates";
import type { Entry } from "./history";

// Langganan (tagihan berulang). Disimpan di vault terenkripsi. Tagihan yang sudah jatuh tempo muncul
// otomatis sebagai pengeluaran bertanda `sub` di bulan itu (tidak disimpan sebagai catatan di server),
// sehingga saldo, ringkasan, target, dan riwayat ikut berubah tanpa input manual.

export type Cycle = "monthly" | "yearly";
export type Subscription = {
  id: string;
  nama: string;
  amt: number;
  cycle: Cycle;
  /** tanggal tagih 1-31 (bulan pendek memakai hari terakhir bulan itu) */
  day: number;
  /** bulan tagih 1-12, hanya untuk tahunan */
  month: number;
  /** tagihan dihitung mulai tanggal ini (YYYY-MM-DD) */
  start: string;
  /** berhenti = tagihan setelah `until` tidak dihitung; riwayat sebelumnya tetap */
  status: "active" | "ended";
  until?: string;
  /** kategori pengeluaran untuk tagihan ini */
  cat: string;
};

export type Charge = { sub: Subscription; date: string; amt: number };

export const SUBS_MAX = 60;
export const SUB_NAME_MAX = 30;
const pad = (n: number) => String(n).padStart(2, "0");

/** Tanggal tagih sebuah langganan pada bulan `month` (YYYY-MM), atau null bila bulan itu tidak ditagih. */
export function chargeDate(s: Subscription, month: string): string | null {
  const m = Number(month.slice(5, 7));
  if (s.cycle === "yearly" && s.month !== m) return null;
  return `${month}-${pad(Math.min(s.day, daysInMonth(month)))}`;
}

/** Semua tagihan pada satu bulan (termasuk yang belum jatuh tempo). */
export function chargesIn(subs: Subscription[], month: string): Charge[] {
  const out: Charge[] = [];
  for (const s of subs) {
    const date = chargeDate(s, month);
    if (!date || date < s.start) continue;
    if (s.status === "ended" && (!s.until || date > s.until)) continue;
    out.push({ sub: s, date, amt: s.amt });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Tagihan yang sudah jatuh tempo (<= hari ini) menjadi pengeluaran bertanda `sub`. */
export function dueEntries(subs: Subscription[], month: string, today: string): Entry[] {
  return chargesIn(subs, month)
    .filter((c) => c.date <= today)
    .map((c) => ({ id: `sub:${c.sub.id}:${c.date}`, occurredOn: c.date, amt: c.amt, type: "out" as const, cat: c.sub.cat, note: c.sub.nama, ts: `${c.date}T00:00:00`, sub: true as const }));
}

/** Tagihan bulan ini yang belum jatuh tempo (setelah hari ini). */
export function upcomingIn(subs: Subscription[], month: string, today: string): Charge[] {
  return chargesIn(subs, month).filter((c) => c.date > today);
}

/** Pembersihan isi vault hasil dekripsi: buang yang tidak valid, tidak pernah melempar. */
export function cleanSubs(v: unknown, ok: (s: string) => boolean): Subscription[] {
  const out: Subscription[] = [];
  if (!Array.isArray(v)) return out;
  for (const raw of v.slice(0, SUBS_MAX)) {
    const { id, nama, amt, day, month, start, cycle, status, until, cat } = (raw ?? {}) as Partial<Subscription>;
    if (typeof id !== "string" || typeof nama !== "string" || !nama.trim() || !Number.isSafeInteger(amt) || amt! <= 0 || !Number.isInteger(day) || day! < 1 || day! > 31 || typeof start !== "string" || !ok(start)) continue;
    const ended = status === "ended";
    out.push({
      id: id.slice(0, 60),
      nama: nama.trim().slice(0, SUB_NAME_MAX),
      amt: amt!,
      cycle: cycle === "yearly" ? "yearly" : "monthly",
      day: day!,
      month: Number.isInteger(month) && month! >= 1 && month! <= 12 ? month! : 1,
      start,
      status: ended ? "ended" : "active",
      until: ended && typeof until === "string" && ok(until) ? until : undefined,
      cat: typeof cat === "string" && cat ? cat.slice(0, 40) : "out-tagihan",
    });
  }
  return out;
}
