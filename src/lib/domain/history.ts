import type { Category } from "./categories";

export type Entry = {
  id: string;
  occurredOn: string;
  amt: number;
  type: "in" | "out";
  cat: string;
  note: string;
  ts: string;
  /** menunggu sinkron ke server (antrean offline) */
  pending?: boolean;
  /** tagihan langganan otomatis (bukan catatan di server): tidak bisa diubah/dihapus dari riwayat */
  sub?: true;
};

export type DayGroup = { date: string; entries: Entry[]; totalIn: number; totalOut: number };

export function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => (a.occurredOn === b.occurredOn ? b.ts.localeCompare(a.ts) : b.occurredOn.localeCompare(a.occurredOn)));
}

export function groupByDay(entries: Entry[]): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const e of sortEntries(entries)) {
    const g = map.get(e.occurredOn) ?? { date: e.occurredOn, entries: [], totalIn: 0, totalOut: 0 };
    g.entries.push(e);
    if (e.type === "in") g.totalIn += e.amt;
    else g.totalOut += e.amt;
    map.set(e.occurredOn, g);
  }
  return [...map.values()];
}

export function totals(entries: Entry[]): { in: number; out: number; saldo: number } {
  let i = 0;
  let o = 0;
  for (const e of entries) {
    if (e.type === "in") i += e.amt;
    else o += e.amt;
  }
  return { in: i, out: o, saldo: i - o };
}

export type Filter = { query: string; cat: string; type: "all" | "in" | "out" };

/** Pencarian dan filter di perangkat (PRD 8.4): catatan, nama kategori, atau nominal. */
export function filterEntries(entries: Entry[], f: Filter, categories: Category[]): Entry[] {
  const q = f.query.trim().toLocaleLowerCase("id");
  const qDigits = q.replace(/\D/g, "");
  return entries.filter((e) => {
    if (f.type !== "all" && e.type !== f.type) return false;
    if (f.cat !== "all" && e.cat !== f.cat) return false;
    if (!q) return true;
    const name = categories.find((c) => c.id === e.cat)?.nama.toLocaleLowerCase("id") ?? "";
    return e.note.toLocaleLowerCase("id").includes(q) || name.includes(q) || (qDigits.length > 0 && String(e.amt).includes(qDigits));
  });
}

/** Tumpuk operasi yang menunggu sinkron di atas data server (antrean offline). */
export function overlayPending(server: Entry[], puts: Entry[], deletes: ReadonlySet<string>): Entry[] {
  const putIds = new Set(puts.map((p) => p.id));
  const base = server.filter((e) => !deletes.has(e.id) && !putIds.has(e.id));
  return [...base, ...puts.filter((p) => !deletes.has(p.id)).map((p) => ({ ...p, pending: true }))];
}
