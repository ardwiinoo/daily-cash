import { categoryName, type Category } from "./categories";
import { monthRange } from "./dates";
import type { EntryView } from "./history";

/** Pure summary figures. Only readable entries count; unreadable ones are reported, never summed. */
type Readable = EntryView & { content: NonNullable<EntryView["content"]> };
const readable = (entries: EntryView[]): Readable[] => entries.filter((e): e is Readable => e.content !== null);
const inMonth = (e: EntryView, month: string) => e.occurredOn.startsWith(month);

export const MAX_SLICES = 6;
export const COMBINED_NAME = "Lainnya gabungan";

export const unreadableCount = (entries: EntryView[]) => entries.filter((e) => e.content === null).length;

export function monthTotals(entries: EntryView[], month: string): { income: number; expense: number; diff: number } {
  let income = 0;
  let expense = 0;
  for (const e of readable(entries)) {
    if (!inMonth(e, month)) continue;
    if (e.content.type === "in") income += e.content.amt;
    else expense += e.content.amt;
  }
  return { income, expense, diff: income - expense };
}

/** All income minus all expenses over every entry given (all months). */
export function balance(entries: EntryView[]): number {
  return readable(entries).reduce((n, e) => n + (e.content.type === "in" ? e.content.amt : -e.content.amt), 0);
}

export type Slice = { id: string | null; name: string; amount: number; pct: number; combined?: boolean };

/** Expenses of a month by category. More than 6 categories: the 5 largest plus one combined slice. */
export function categoryShares(entries: EntryView[], cats: Category[], month: string): { total: number; slices: Slice[] } {
  const known = new Set(cats.map((c) => c.id));
  const order = new Map(cats.map((c, i) => [c.id, i]));
  const sums = new Map<string, number>();
  let total = 0;
  for (const e of readable(entries)) {
    if (e.content.type !== "out" || !inMonth(e, month)) continue;
    const key = known.has(e.content.cat) ? e.content.cat : "";
    sums.set(key, (sums.get(key) ?? 0) + e.content.amt);
    total += e.content.amt;
  }
  const rows = [...sums.entries()]
    .map(([id, amount]) => ({ id: id || null, name: id ? categoryName(cats, id) : "Tanpa kategori", amount }))
    .sort((a, b) => b.amount - a.amount || (order.get(a.id ?? "") ?? 1e9) - (order.get(b.id ?? "") ?? 1e9));
  const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
  if (rows.length <= MAX_SLICES) return { total, slices: rows.map((r) => ({ ...r, pct: pct(r.amount) })) };
  const head = rows.slice(0, MAX_SLICES - 1);
  const rest = rows.slice(MAX_SLICES - 1).reduce((n, r) => n + r.amount, 0);
  return {
    total,
    slices: [...head.map((r) => ({ ...r, pct: pct(r.amount) })), { id: null, name: COMBINED_NAME, amount: rest, pct: pct(rest), combined: true }],
  };
}

export type DayBar = { day: number; date: string; expense: number };

export function dailySeries(entries: EntryView[], month: string): DayBar[] {
  const last = Number(monthRange(`${month}-01`).to.slice(8));
  const sums = new Array<number>(last + 1).fill(0);
  for (const e of readable(entries)) if (e.content.type === "out" && inMonth(e, month)) sums[Number(e.occurredOn.slice(8))] += e.content.amt;
  return Array.from({ length: last }, (_, i) => ({ day: i + 1, date: `${month}-${String(i + 1).padStart(2, "0")}`, expense: sums[i + 1] }));
}

export type MonthBar = { month: string; income: number; expense: number };

export const shiftMonth = (month: string, by: number): string => {
  const [y, m] = month.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** `n` months ending at `endMonth`, oldest first; months without entries are zero. */
export function monthlySeries(entries: EntryView[], endMonth: string, n = 6): MonthBar[] {
  return Array.from({ length: n }, (_, i) => {
    const month = shiftMonth(endMonth, i - (n - 1));
    const t = monthTotals(entries, month);
    return { month, income: t.income, expense: t.expense };
  });
}

/** The largest expense category and the largest expense day of a month; null when there are no expenses. */
export function biggest(entries: EntryView[], cats: Category[], month: string): { category: { name: string; amount: number }; day: { date: string; amount: number } } | null {
  const shares = categoryShares(entries, cats, month);
  if (shares.total === 0) return null;
  const top = shares.slices[0]; // slices are sorted by amount; a combined slice is never first because it holds the smallest ones
  const days = dailySeries(entries, month);
  let best = days[0];
  for (const d of days) if (d.expense > best.expense) best = d;
  return { category: { name: top.name, amount: top.amount }, day: { date: best.date, amount: best.expense } };
}
