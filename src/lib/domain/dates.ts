// Tanggal lokal perangkat (PRD 7.2: occurred_on = tanggal lokal pengguna). Murni, tanpa efek samping.

const pad = (n: number) => String(n).padStart(2, "0");

export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const currentMonth = (now: Date = new Date()) => todayLocal(now).slice(0, 7);
export const monthKeyOf = (date: string) => date.slice(0, 7);

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Masa depan ditolak (PRD 8.2). */
export function isFuture(date: string, now: Date = new Date()): boolean {
  return date > todayLocal(now);
}

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

export function daysInMonth(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function monthRange(key: string): { from: string; to: string } {
  return { from: `${key}-01`, to: `${key}-${pad(daysInMonth(key))}` };
}

/** Waktu lokal ISO dengan selisih zona, mis. 2026-12-01T07:00:00+07:00. */
export function localIso(now: Date = new Date()): string {
  const off = -now.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `${todayLocal(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

export function formatMonthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
}

export function formatDayLabel(date: string, now: Date = new Date()): string {
  if (date === todayLocal(now)) return "Hari ini";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date === todayLocal(y)) return "Kemarin";
  const [yy, mm, dd] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short" }).format(new Date(yy, mm - 1, dd));
}

/** Pecah rentang [from, to] menjadi potongan <= maxDays hari (batas API 400 hari). */
export function chunkRange(from: string, to: string, maxDays = 366): Array<{ from: string; to: string }> {
  const out: Array<{ from: string; to: string }> = [];
  let cur = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cur <= end) {
    const next = new Date(cur);
    next.setUTCDate(next.getUTCDate() + maxDays - 1);
    const stop = next < end ? next : end;
    out.push({ from: cur.toISOString().slice(0, 10), to: stop.toISOString().slice(0, 10) });
    cur = new Date(stop);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "2026-11-30" -> "30 Nov 2026" (singkatan bulan tetap, tidak bergantung ICU peramban). */
export function formatShortDate(date: string): string {
  const [y, m, day] = date.split("-").map(Number);
  return `${day} ${MONTHS_SHORT[m - 1]} ${y}`;
}
