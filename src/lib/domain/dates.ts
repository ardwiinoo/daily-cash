/** Calendar dates as "YYYY-MM-DD" strings. Nothing here reads the clock: "today" is an argument. */
export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2100-12-31";

export const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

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

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** "Sabtu, 20 Des 2026" */
export function dateShort(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[weekday(date)]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "20 Des 2026" */
export const dateBrief = (date: string) => dateShort(date).split(", ")[1];

/** For narrow places: "Sab, 20 Des" this year, "20 Des 2025" in another one. */
export const dateChip = (date: string, today: string) =>
  date.slice(0, 4) === today.slice(0, 4) ? `${WEEKDAYS[weekday(date)].slice(0, 3)}, ${dateBrief(date).slice(0, -5)}` : dateBrief(date);

/** "Sabtu, 20 Desember 2026" */
export function dateLong(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[weekday(date)]}, ${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

/** The same day some months away, or that month's last day when it is shorter. */
export function shiftDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The weeks of the month containing `date`, starting on Sunday; places outside the month are null. */
export function monthGrid(date: string): (string | null)[][] {
  const { from, to, key } = monthRange(date);
  const cells: (string | null)[] = Array.from({ length: weekday(from) }, () => null);
  for (let d = 1; d <= Number(to.slice(8)); d++) cells.push(`${key}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** "Hari ini", "Kemarin", otherwise "Sabtu, 20 Des 2026". */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Hari ini";
  if (date === yesterday(today)) return "Kemarin";
  return dateShort(date);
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
