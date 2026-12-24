import type { Category } from "./categories";
import { categoryName } from "./categories";

export type EntryView = {
  id: string;
  occurredOn: string;
  /** null = could not be decrypted or has a wrong shape. */
  content: { amt: number; type: "in" | "out"; cat: string; note: string; ts: string; sub?: { id: string; period: string } } | null;
  pending?: boolean;
};

export type DayGroup = { date: string; entries: EntryView[]; income: number; expense: number };

const byTsDesc = (a: EntryView, b: EntryView) => (b.content?.ts ?? "").localeCompare(a.content?.ts ?? "") || b.id.localeCompare(a.id);

/** Newest day first, newest entry first; totals count readable entries only. */
export function groupByDay(entries: EntryView[]): DayGroup[] {
  const map = new Map<string, EntryView[]>();
  for (const e of entries) map.set(e.occurredOn, [...(map.get(e.occurredOn) ?? []), e]);
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => {
      const sortedList = [...list].sort(byTsDesc);
      let income = 0;
      let expense = 0;
      for (const e of sortedList) {
        if (!e.content) continue;
        if (e.content.type === "in") income += e.content.amt;
        else expense += e.content.amt;
      }
      return { date, entries: sortedList, income, expense };
    });
}

export type Filters = { query?: string; type?: "all" | "in" | "out"; cat?: string; from?: string; to?: string };

const norm = (s: string) => s.toLocaleLowerCase("id-ID");

/** Search note, category name, and (for digit queries) the amount. Unreadable entries only show with no search or filter. */
export function filterEntries(entries: EntryView[], f: Filters, cats: Category[]): EntryView[] {
  const q = norm((f.query ?? "").trim());
  const digits = q.replace(/[.\s]/g, "");
  const amountQuery = /^\d+$/.test(digits) ? Number(digits) : null;
  const active = q !== "" || (f.type && f.type !== "all") || !!f.cat || !!f.from || !!f.to;
  return entries.filter((e) => {
    if (!e.content) return !active;
    const c = e.content;
    if (f.type && f.type !== "all" && c.type !== f.type) return false;
    if (f.cat && c.cat !== f.cat) return false;
    if (f.from && e.occurredOn < f.from) return false;
    if (f.to && e.occurredOn > f.to) return false;
    if (!q) return true;
    if (amountQuery !== null && c.amt === amountQuery) return true;
    return norm(c.note).includes(q) || norm(categoryName(cats, c.cat)).includes(q);
  });
}
