import { monthRange } from "./dates";
import type { EntryView } from "./history";
import { MAX_AMOUNT } from "./money";
import { sAndM, type PaidMap, type Subscription } from "./subscriptions";

/** Pure target figures. "Today" is an argument; there is no clock, storage, or network here. */
export type Targets = { target: number; catTargets: Record<string, number> };
export type Alerts = Record<string, true>;

const ALERT_KEY = /^(\d{4}-\d{2}):(all|[0-9a-z]{8}):(80|100|proj)$/;
export const alertKey = (month: string, scope: string, level: 80 | 100 | "proj") => `${month}:${scope}:${level}`;

const validAmount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= MAX_AMOUNT;

/** Sanitises targets read from the vault. Never throws. */
export function cleanTargets(target: unknown, catTargets: unknown): Targets {
  const cat: Record<string, number> = {};
  if (typeof catTargets === "object" && catTargets !== null && !Array.isArray(catTargets))
    for (const [id, v] of Object.entries(catTargets)) if (/^[0-9a-z]{8}$/.test(id) && validAmount(v)) cat[id] = v;
  return { target: validAmount(target) ? target : 0, catTargets: cat };
}

/** Keeps well-formed keys from the last 13 months only. */
export function cleanAlerts(value: unknown, today?: string): Alerts {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  let oldest = "";
  if (today) {
    const [y, m] = today.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 - 13, 1));
    oldest = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  const out: Alerts = {};
  for (const [k, v] of Object.entries(value)) {
    const m = ALERT_KEY.exec(k);
    if (v === true && m && (!oldest || m[1] >= oldest)) out[k] = true;
  }
  return out;
}

const dayOf = (today: string) => Number(today.slice(8));
const daysIn = (today: string) => Number(monthRange(today).to.slice(8));

export type Figures = {
  V: number;
  S: number;
  M: number;
  used: number;
  target: number;
  /** used as a percent of the target (0 when there is no target), not capped. */
  pct: number;
  /** Only for the current month with a target. */
  allowance: number | null;
  /** Only for the current month, from day 5, when V is above zero. */
  projection: number | null;
};

/**
 * V = expenses without a subscription reference, S = expenses with one (by record date), used = V + S.
 * M = pending and overdue subscription charges of this month's period (never part of used).
 */
export function figures(input: {
  entries: EntryView[];
  subs: Subscription[];
  skips: Record<string, true>;
  paid: PaidMap;
  target: number;
  month: string;
  today: string;
}): Figures {
  const { entries, subs, skips, paid, target, month, today } = input;
  let V = 0;
  let S = 0;
  for (const e of entries) {
    if (!e.content || e.content.type !== "out" || !e.occurredOn.startsWith(month)) continue;
    if (e.content.sub) S += e.content.amt;
    else V += e.content.amt;
  }
  const current = today.startsWith(month);
  const M = current ? sAndM(subs, paid, skips, month, today).M : 0;
  const used = V + S;
  const d = dayOf(today);
  const D = daysIn(today);
  const allowance = current && target > 0 ? Math.max(0, Math.floor((target - V - S - M) / (D - d + 1))) : null;
  const projection = current && d >= 5 && V > 0 ? Math.round((V / d) * D) + S + M : null;
  return { V, S, M, used, target, pct: target > 0 ? Math.round((used / target) * 100) : 0, allowance, projection };
}

export type Warning = { scope: string; level: 80 | 100 };

/** For one target: which of the 80% and 100% levels are reached and not recorded yet. Highest level first. */
export function levelsReached(used: number, target: number, month: string, scope: string, alerts: Alerts): Warning[] {
  if (target <= 0) return [];
  const out: Warning[] = [];
  if (used * 100 >= target * 100 && !alerts[alertKey(month, scope, 100)]) out.push({ scope, level: 100 });
  if (used * 100 >= target * 80 && !alerts[alertKey(month, scope, 80)]) out.push({ scope, level: 80 });
  return out;
}

export type SaveCheck = { toast: Warning | "projection" | null; record: string[] };

/**
 * After a new expense is saved in the current month. `usedByScope` holds the used amount of the whole month under
 * "all" and of each category under its id. Several levels crossed at once give one toast (the highest; the monthly
 * target wins over a category) and all of them are recorded. The projection note only appears when no threshold
 * warning was shown and it has not been shown this month.
 */
export function checkAfterSave(input: {
  month: string;
  targets: Targets;
  usedByScope: Record<string, number>;
  alerts: Alerts;
  projection: number | null;
}): SaveCheck {
  const { month, targets, usedByScope, alerts, projection } = input;
  const all = levelsReached(usedByScope.all ?? 0, targets.target, month, "all", alerts);
  const perCat = Object.entries(targets.catTargets).flatMap(([id, t]) => levelsReached(usedByScope[id] ?? 0, t, month, id, alerts));
  const reached = [...all, ...perCat];
  const record = reached.map((w) => alertKey(month, w.scope, w.level));
  const pick = (level: 80 | 100) => all.find((w) => w.level === level) ?? perCat.find((w) => w.level === level);
  const top = pick(100) ?? pick(80);
  if (top) return { toast: top, record };
  const key = alertKey(month, "all", "proj");
  if (targets.target > 0 && projection !== null && projection > targets.target && !alerts[key]) return { toast: "projection", record: [key] };
  return { toast: null, record: [] };
}

export const WARNING_TEXT = {
  80: "Sudah sekitar 80% dari targetmu bulan ini.",
  100: "Targetmu bulan ini sudah tercapai. Tidak apa-apa, kita pantau pelan-pelan.",
  projection: "Kalau pola ini berlanjut, bulan ini bisa melewati target. Cek pelan-pelan ya.",
} as const;

export function warningText(t: Warning | "projection", categoryName?: string): string {
  if (t === "projection") return WARNING_TEXT.projection;
  if (t.scope === "all" || !categoryName) return WARNING_TEXT[t.level];
  return t.level === 80 ? `Sudah sekitar 80% dari target ${categoryName} bulan ini.` : `Target ${categoryName} bulan ini sudah tercapai. Tidak apa-apa, kita pantau pelan-pelan.`;
}

/** Whether `date` still belongs to the current month of `today` (warnings only follow current-month saves). */
export const isCurrentMonth = (date: string, today: string) => date.slice(0, 7) === today.slice(0, 7);

