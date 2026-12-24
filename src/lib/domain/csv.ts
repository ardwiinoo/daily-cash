import type { Category } from "./categories";
import { categoryName } from "./categories";
import type { EntryView } from "./history";

export const HEADER = "tanggal,jenis,kategori,jumlah,catatan";
export const TRIGGERS = ["=", "+", "-", "@", "\t", "\r"];

/** Text cells starting with a formula character get a leading quote, then standard CSV quoting. */
export function textCell(value: string): string {
  const guarded = value.length > 0 && TRIGGERS.includes(value[0]) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** UTF-8 BOM + CRLF. Ordered by date then time of saving. Unreadable entries are left out and counted. */
export function buildCsv(entries: EntryView[], cats: Category[]): { text: string; skipped: number } {
  const readable = entries.filter((e) => e.content);
  const rows = [...readable].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || (a.content!.ts).localeCompare(b.content!.ts));
  const lines = rows.map((e) => {
    const c = e.content!;
    return [e.occurredOn, c.type === "in" ? "masuk" : "keluar", textCell(categoryName(cats, c.cat)), String(c.amt), textCell(c.note)].join(",");
  });
  return { text: `\uFEFF${[HEADER, ...lines].join("\r\n")}\r\n`, skipped: entries.length - readable.length };
}
