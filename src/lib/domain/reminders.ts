/** Pure rules for the daily reminder. The database function claim_due_reminders applies the same rules in SQL. */

export const DEFAULT_TIME = "20:00";
export const ALL_DAYS = 127; // bit 0 = Sunday ... bit 6 = Saturday
export const WINDOW_MINUTES = 120;
export const MAX_DEVICES = 10;
export const TESTS_PER_HOUR = 5;
export const REMINDER_TITLE = "Kas Harian";
export const REMINDER_BODY = "Sudah mencatat hari ini? Satu menit cukup.";
export const REMINDER_LINK = "/";

export const validTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const validDays = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 127;

export function validZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const hasDay = (days: number, weekday: number): boolean => (days & (1 << weekday)) !== 0;

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** The local calendar date, minutes since local midnight, and weekday (0 = Sunday) of an instant in a time zone. */
export function localParts(now: Date, tz: string): { date: string; minutes: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")), weekday: WEEKDAYS[get("weekday")] ?? 0 };
}

export type Settings = { enabled: boolean; time: string; days: number; tz: string; lastSentOn: string | null };

/** True when a reminder should be claimed now: on, a selected day, not yet sent today, and within the window after the chosen time (the window ends at local midnight). */
export function isDue(s: Settings, now: Date): boolean {
  if (!s.enabled) return false;
  const l = localParts(now, s.tz);
  if (!hasDay(s.days, l.weekday) || s.lastSentOn === l.date) return false;
  const start = minutesOf(s.time);
  return l.minutes >= start && l.minutes <= Math.min(start + WINDOW_MINUTES, 24 * 60 - 1);
}

const EXACT_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);
const SUFFIXES = [".push.apple.com", ".notify.windows.com"];

/** The server posts to this URL, so only https on a known push service is accepted (never IPs, ports, or credentials). */
export function allowedEndpoint(raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port !== "" || u.username !== "" || u.password !== "") return false;
  const host = u.hostname.toLowerCase();
  return EXACT_HOSTS.has(host) || SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

export const validP256dh = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{87}$/.test(s);
export const validAuth = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{22}$/.test(s);
