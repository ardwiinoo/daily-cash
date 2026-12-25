import { addDays, monthRange, shiftDate } from "./dates";
import type { EntryView } from "./history";
import { chargesIn, OVERDUE_WINDOW_DAYS, periodOf, periodStart, statusOf, type PaidMap, type Subscription } from "./subscriptions";

/** What the balance would do if only the subscriptions happened. Never stored, and never part of a real figure. */
export type Point = { date: string; value: number };

/** The real balance at the end of each day from `from` to `today`; only days on which it changed, plus both ends. */
export function balanceHistory(entries: EntryView[], from: string, today: string): Point[] {
  const byDay = new Map<string, number>();
  let value = 0;
  for (const e of entries) {
    if (!e.content || e.occurredOn > today) continue;
    const by = e.content.type === "in" ? e.content.amt : -e.content.amt;
    if (e.occurredOn <= from) value += by;
    else byDay.set(e.occurredOn, (byDay.get(e.occurredOn) ?? 0) + by);
  }
  const out: Point[] = [{ date: from, value }];
  for (const date of [...byDay.keys()].sort()) {
    value += byDay.get(date)!;
    out.push({ date, value });
  }
  if (out.at(-1)!.date !== today) out.push({ date: today, value });
  return out;
}

/** The day the projection ends: the same day, `months` later. */
export const projectionEnd = (today: string, months: number) => shiftDate(today, months);

/** Steps down from today's balance on each unpaid charge up to `months` later. Charges whose date has passed count today. */
export function project(balance: number, subs: Subscription[], skips: Record<string, true>, paid: PaidMap, today: string, months: number): Point[] {
  const end = projectionEnd(today, months);
  const due = new Map<string, number>();
  for (let period = periodOf(addDays(today, -OVERDUE_WINDOW_DAYS)); period <= periodOf(end); period = periodOf(addDays(monthRange(periodStart(period)).to, 1)))
    for (const c of chargesIn(subs, period)) {
      if (c.date > end) continue;
      const status = statusOf(c, paid, skips, today);
      if (status !== "pending" && status !== "overdue") continue;
      const on = c.date < today ? today : c.date;
      due.set(on, (due.get(on) ?? 0) + c.sub.amt);
    }
  let value = balance - (due.get(today) ?? 0);
  const out: Point[] = [{ date: today, value }];
  for (const date of [...due.keys()].filter((d) => d > today).sort()) {
    value -= due.get(date)!;
    out.push({ date, value });
  }
  if (out.at(-1)!.date !== end) out.push({ date: end, value });
  return out;
}

export const perYear = (s: Pick<Subscription, "amt" | "cycle">) => (s.cycle === "yearly" ? s.amt : s.amt * 12);

const dayNumber = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
/** Where a date lies between two others, from 0 to 1. */
export const along = (date: string, from: string, to: string) => (dayNumber(date) - dayNumber(from)) / Math.max(1, dayNumber(to) - dayNumber(from));

/** A stepped line in a 100 x 100 box: flat until the next point, then straight to its value. */
export function stepPath(points: Point[], from: string, to: string, low: number, high: number): string {
  const n = (v: number) => Math.round(v * 100) / 100;
  const y = (v: number) => n(100 - ((v - low) / Math.max(1, high - low)) * 100);
  return points.map((p, i) => (i === 0 ? `M${n(along(p.date, from, to) * 100)} ${y(p.value)}` : `H${n(along(p.date, from, to) * 100)}V${y(p.value)}`)).join("");
}
