/** Calendar dates as "YYYY-MM-DD" strings. Nothing here reads the clock: "today" is an argument. */
export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2100-12-31";

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** The device's local calendar date for the given instant. */
export function todayLocal(now: Date): string {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A real calendar date between 2000-01-01 and 2100-12-31. */
export function isRealDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (y < 2000 || y > 2100) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const yesterday = (today: string) => addDays(today, -1);

/** Only today or earlier may be recorded. */
export const isAllowedDate = (date: string, today: string) => isRealDate(date) && date <= today;

/** "Hari ini", "Kemarin", otherwise "Sabtu, 20 Des 2026". */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Hari ini";
  if (date === yesterday(today)) return "Kemarin";
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[wd]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** First and last day of the month containing `date`. */
export function monthRange(date: string): { from: string; to: string; key: string } {
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${pad(y, 4)}-${pad(m)}-01`, to: `${pad(y, 4)}-${pad(m)}-${pad(last)}`, key: `${pad(y, 4)}-${pad(m)}` };
}

export function previousMonth(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return m === 1 ? `${pad(y - 1, 4)}-12-01` : `${pad(y, 4)}-${pad(m - 1)}-01`;
}

export function monthLabel(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
