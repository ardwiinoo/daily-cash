import { sha256 } from "@noble/hashes/sha2.js";
import { addDays, isRealDate, monthRange } from "./dates";
import { MAX_AMOUNT } from "./money";

/** Pure subscription logic. "Today" is always an argument; statuses come from data, never from a stored flag. */
export type Cycle = "monthly" | "yearly";
export type Subscription = {
  id: string;
  name: string;
  amt: number;
  cycle: Cycle;
  day: number;
  month?: number;
  start: string;
  until?: string;
  cat: string;
};

export const MAX_SUBS = 60;
export const MAX_SUB_NAME = 30;
export const OVERDUE_WINDOW_DAYS = 60;
const SKIP_KEEP_MONTHS = 13;
const SOON_DAYS = 3;

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[0-9a-z]{8}$/;

export const periodOf = (date: string) => date.slice(0, 7);
export const periodStart = (period: string) => `${period}-01`;

/** Checks one subscription; returns null when it is not valid. Unknown fields are dropped here. */
export function cleanSub(v: unknown): Subscription | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !ID.test(o.id)) return null;
  if (typeof o.name !== "string") return null;
  const name = o.name.trim();
  if (name === "" || [...name].length > MAX_SUB_NAME) return null;
  if (typeof o.amt !== "number" || !Number.isInteger(o.amt) || o.amt < 1 || o.amt > MAX_AMOUNT) return null;
  if (o.cycle !== "monthly" && o.cycle !== "yearly") return null;
  if (typeof o.day !== "number" || !Number.isInteger(o.day) || o.day < 1 || o.day > 31) return null;
  let month: number | undefined;
  if (o.cycle === "yearly") {
    if (typeof o.month !== "number" || !Number.isInteger(o.month) || o.month < 1 || o.month > 12) return null;
    month = o.month;
  }
  if (!isRealDate(o.start)) return null;
  if (o.until !== undefined && !isRealDate(o.until)) return null;
  if (typeof o.cat !== "string" || o.cat === "") return null;
  const out: Subscription = { id: o.id, name, amt: o.amt, cycle: o.cycle, day: o.day, start: o.start, cat: o.cat };
  if (month !== undefined) out.month = month;
  if (o.until !== undefined) out.until = o.until as string;
  return out;
}

/** Invalid ones are dropped, never thrown on. Duplicate ids keep the first. */
export function cleanSubs(value: unknown): Subscription[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: Subscription[] = [];
  for (const v of value) {
    const s = cleanSub(v);
    if (s && !seen.has(s.id)) {
      seen.add(s.id);
      out.push(s);
    }
  }
  return out;
}

export const skipKey = (subId: string, period: string) => `${subId}:${period}`;

/** Keeps well-formed keys; when `today` is given, drops those older than 13 months. */
export function cleanSkips(value: unknown, today?: string): Record<string, true> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  let oldest = "";
  if (today) {
    const [y, m] = today.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 - SKIP_KEEP_MONTHS, 1));
    oldest = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  const out: Record<string, true> = {};
  for (const [k, v] of Object.entries(value)) {
    const m = /^([0-9a-z]{8}):(\d{4}-\d{2})$/.exec(k);
    if (v === true && m && PERIOD.test(m[2]) && (!oldest || m[2] >= oldest)) out[k] = true;
  }
  return out;
}

type SubState = { subs: Subscription[]; skips: Record<string, true> };
/** A deleted subscription with everything that belonged to it. Paid months need nothing: they follow from its id. */
export type DroppedSub = { sub: Subscription; at: number; skips: Record<string, true> };

/** Removes a subscription and its skipped months. */
export function dropSub({ subs, skips }: SubState, id: string): SubState & { removed: DroppedSub | null } {
  const at = subs.findIndex((s) => s.id === id);
  if (at < 0) return { subs, skips, removed: null };
  const mine = (k: string) => k.startsWith(`${id}:`);
  const pick = (own: boolean) => Object.fromEntries(Object.entries(skips).filter(([k]) => mine(k) === own));
  return { subs: subs.filter((s) => s.id !== id), skips: pick(false), removed: { sub: subs[at], at, skips: pick(true) } };
}

/** Puts it back in its place, keeping what changed meanwhile; null when the list is full. */
export function putBackSub({ subs, skips }: SubState, { sub, at, skips: own }: DroppedSub): SubState | null {
  if (subs.some((s) => s.id === sub.id)) return { subs, skips };
  if (subs.length >= MAX_SUBS) return null;
  return { subs: [...subs.slice(0, at), sub, ...subs.slice(at)], skips: { ...skips, ...own } };
}

/** Its last day has passed. */
export const hasEnded = (s: Subscription, today: string) => s.until !== undefined && s.until < today;

export type ValidationReason = "name" | "amount" | "day" | "month" | "start" | "until" | "category" | "limit" | "duplicate_id";

/** Form validation for add and edit. `count` is the number of existing subscriptions. */
export function validateSub(input: unknown, count: number, isNew: boolean): { ok: true; value: Subscription } | { ok: false; reason: ValidationReason } {
  if (isNew && count >= MAX_SUBS) return { ok: false, reason: "limit" };
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (name === "" || [...name].length > MAX_SUB_NAME) return { ok: false, reason: "name" };
  if (typeof o.amt !== "number" || !Number.isInteger(o.amt) || o.amt < 1 || o.amt > MAX_AMOUNT) return { ok: false, reason: "amount" };
  if (typeof o.day !== "number" || !Number.isInteger(o.day) || o.day < 1 || o.day > 31) return { ok: false, reason: "day" };
  if (o.cycle === "yearly" && (typeof o.month !== "number" || o.month < 1 || o.month > 12)) return { ok: false, reason: "month" };
  if (!isRealDate(o.start)) return { ok: false, reason: "start" };
  if (o.until !== undefined && o.until !== "" && (!isRealDate(o.until) || o.until < (o.start as string))) return { ok: false, reason: "until" };
  if (typeof o.cat !== "string" || o.cat === "") return { ok: false, reason: "category" };
  const s = cleanSub({ ...o, name, until: o.until === "" ? undefined : o.until });
  return s ? { ok: true, value: s } : { ok: false, reason: "name" };
}

export function validationText(r: ValidationReason): string {
  switch (r) {
    case "name":
      return `Nama harus diisi, paling panjang ${MAX_SUB_NAME} huruf.`;
    case "amount":
      return "Nominal harus angka bulat lebih dari nol.";
    case "day":
      return "Tanggal tagihan antara 1 sampai 31.";
    case "month":
      return "Pilih bulan tagihan tahunan.";
    case "start":
      return "Tanggal mulai belum benar.";
    case "until":
      return "Tanggal berakhir tidak boleh sebelum tanggal mulai.";
    case "category":
      return "Pilih kategori.";
    case "limit":
      return `Langganan sudah mencapai batas ${MAX_SUBS}. Hapus yang sudah tidak dipakai dulu.`;
    default:
      return "Belum bisa disimpan.";
  }
}

const lastDay = (period: string) => Number(monthRange(periodStart(period)).to.slice(8));

/** The charge date in a period, or null when there is no charge (other month of a yearly one, before start, after until). */
export function chargeDate(sub: Subscription, period: string): string | null {
  if (!PERIOD.test(period)) return null;
  if (sub.cycle === "yearly" && Number(period.slice(5)) !== sub.month) return null;
  const date = `${period}-${String(Math.min(sub.day, lastDay(period))).padStart(2, "0")}`;
  if (date < sub.start) return null;
  if (sub.until && date > sub.until) return null;
  return date;
}

export type Charge = { sub: Subscription; period: string; date: string };

export function chargesIn(subs: Subscription[], period: string): Charge[] {
  const out: Charge[] = [];
  for (const sub of subs) {
    const date = chargeDate(sub, period);
    if (date) out.push({ sub, period, date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name, "id-ID"));
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** First 16 bytes of SHA-256("kas/sub/v1|" + subId + "|" + period), version 8, RFC 4122 variant, as a UUID. */
export function subEntryId(subId: string, period: string): string {
  const b = sha256(new TextEncoder().encode(`kas/sub/v1|${subId}|${period}`)).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export type Status = "paid" | "skipped" | "pending" | "overdue";
/** Amount actually recorded, by entry id, for every subscription record that exists. */
export type PaidMap = ReadonlyMap<string, number>;

/**
 * paid wins over skipped; otherwise a charge is pending until its date has passed, then overdue.
 * An unmarked charge older than 60 days is outside the window and has no status (null).
 */
export function statusOf(c: Charge, paid: PaidMap, skips: Record<string, true>, today: string): Status | null {
  if (paid.has(subEntryId(c.sub.id, c.period))) return "paid";
  if (skips[skipKey(c.sub.id, c.period)]) return "skipped";
  if (c.date >= today) return "pending";
  return c.date >= addDays(today, -OVERDUE_WINDOW_DAYS) ? "overdue" : null;
}

export type Row = Charge & { status: Status; amount: number };
export type Group = { rows: Row[]; count: number; total: number };
export type Groups = Record<Status, Group>;

const emptyGroups = (): Groups => ({
  overdue: { rows: [], count: 0, total: 0 },
  pending: { rows: [], count: 0, total: 0 },
  paid: { rows: [], count: 0, total: 0 },
  skipped: { rows: [], count: 0, total: 0 },
});

const previousPeriod = (period: string) => periodOf(addDays(periodStart(period), -1));
const nextPeriod = (period: string) => periodOf(addDays(monthRange(periodStart(period)).to, 1));

/**
 * The month's charges in four groups. When `month` is today's month, unmarked charges from the two earlier
 * periods that are still inside the 60-day window are included as overdue.
 */
export function groupsFor(subs: Subscription[], paid: PaidMap, skips: Record<string, true>, month: string, today: string): Groups {
  const g = emptyGroups();
  const periods = month === periodOf(today) ? [previousPeriod(previousPeriod(month)), previousPeriod(month), month] : [month];
  for (const period of periods) {
    for (const c of chargesIn(subs, period)) {
      const status = statusOf(c, paid, skips, today);
      if (!status) continue;
      if (period !== month && status !== "overdue") continue; // earlier months only matter while still unpaid
      const amount = status === "paid" ? (paid.get(subEntryId(c.sub.id, c.period)) ?? c.sub.amt) : c.sub.amt;
      g[status].rows.push({ ...c, status, amount });
    }
  }
  for (const s of Object.keys(g) as Status[]) {
    g[s].count = g[s].rows.length;
    g[s].total = g[s].rows.reduce((n, r) => n + r.amount, 0);
  }
  return g;
}

/** Forecast for `n` months from `fromMonth`: charges of active subscriptions, skipped ones excluded. */
export function forecast(subs: Subscription[], skips: Record<string, true>, fromMonth: string, n = 12): { period: string; total: number }[] {
  const out: { period: string; total: number }[] = [];
  let period = fromMonth;
  for (let i = 0; i < n; i++) {
    const total = chargesIn(subs, period)
      .filter((c) => !skips[skipKey(c.sub.id, c.period)])
      .reduce((s, c) => s + c.sub.amt, 0);
    out.push({ period, total });
    period = nextPeriod(period);
  }
  return out;
}

/**
 * S = what was actually paid for this period's charges; M = pending and overdue amounts of this period
 * (skipped are in neither). These feed the budget target.
 */
export function sAndM(subs: Subscription[], paid: PaidMap, skips: Record<string, true>, period: string, today: string): { S: number; M: number } {
  let S = 0;
  let M = 0;
  for (const c of chargesIn(subs, period)) {
    const st = statusOf(c, paid, skips, today);
    if (st === "paid") S += paid.get(subEntryId(c.sub.id, c.period)) ?? c.sub.amt;
    else if (st === "pending" || st === "overdue") M += c.sub.amt;
  }
  return { S, M };
}

/** Overdue charges plus pending ones due within the next 3 days (today included). */
export function badgeCount(subs: Subscription[], paid: PaidMap, skips: Record<string, true>, today: string): number {
  const here = periodOf(today);
  const soon = addDays(today, SOON_DAYS);
  let n = 0;
  for (const period of [previousPeriod(previousPeriod(here)), previousPeriod(here), here, nextPeriod(here)]) {
    for (const c of chargesIn(subs, period)) {
      const st = statusOf(c, paid, skips, today);
      if (st === "overdue" || (st === "pending" && c.date <= soon)) n++;
    }
  }
  return n;
}
