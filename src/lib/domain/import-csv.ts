import { sha256 } from "@noble/hashes/sha2.js";
import { activeFor, MAX_CATEGORIES, MAX_NAME, nameKey, type Category } from "./categories";
import { TRIGGERS } from "./csv";
import { isRealDate } from "./dates";
import type { EntryView } from "./history";
import { MAX_AMOUNT } from "./money";

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 50_000;
export const MAX_ENTRIES = 50_000;
export const MAX_NOTE = 200;
export const FALLBACK_NAME = "Lainnya";
const REQUIRED = ["tanggal", "jenis", "kategori", "jumlah", "catatan"] as const;

/** RFC 4180 records: quoted cells, doubled quotes, CRLF or LF, embedded newlines, optional BOM. Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let touched = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (touched || row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    touched = false;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") {
      quoted = true;
      touched = true;
    } else if (ch === ",") {
      endCell();
      touched = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (quoted || cell !== "" || row.length > 0) endRow();
  return rows;
}

/** The exact inverse of the export's formula guard: one leading apostrophe before =, +, -, @, tab or CR. */
export const unguard = (v: string): string => (v.length > 1 && v[0] === "'" && TRIGGERS.includes(v[1]) ? v.slice(1) : v);

export type Invalid = { row: number; reason: string };
export type Parsed = { row: number; date: string; type: "in" | "out"; category: string; amt: number; note: string; ts: string | null; v2Id: string | null };
export type ReadError = { ok: false; error: "empty" | "missing_column" | "too_large" | "too_many_rows"; column?: string };
export type Read = { ok: true; rows: Parsed[]; invalid: Invalid[]; cut: number } | ReadError;

const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && isRealDate(s) && s >= "2000-01-01" && s <= "2099-12-31";
const validTs = (s: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(s)) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

/** Reads a v2 or v3 export: columns by name, extra columns ignored, bad rows reported and skipped. */
export function readCsv(text: string): Read {
  if (text.length > MAX_BYTES) return { ok: false, error: "too_large" };
  const records = parseCsv(text);
  if (records.length === 0) return { ok: false, error: "empty" };
  const head = records[0].map((h) => h.trim().toLowerCase());
  const at = (name: string) => head.indexOf(name);
  const missing = REQUIRED.find((c) => at(c) < 0);
  if (missing) return { ok: false, error: "missing_column", column: missing };
  if (records.length - 1 > MAX_ROWS) return { ok: false, error: "too_many_rows" };
  const [iDate, iType, iCat, iAmt, iNote] = REQUIRED.map(at);
  const iTime = at("waktu");
  const iId = at("id");
  const rows: Parsed[] = [];
  const invalid: Invalid[] = [];
  let cut = 0;
  records.slice(1).forEach((r, k) => {
    const row = k + 2;
    const cell = (i: number) => (i >= 0 ? (r[i] ?? "") : "");
    const date = cell(iDate).trim();
    const kind = cell(iType).trim().toLowerCase();
    const category = unguard(cell(iCat)).trim();
    const amtText = cell(iAmt).trim();
    if (!validDate(date)) return void invalid.push({ row, reason: "Tanggal tidak dikenali (harus YYYY-MM-DD)." });
    if (kind !== "masuk" && kind !== "keluar") return void invalid.push({ row, reason: "Jenis harus masuk atau keluar." });
    if (!/^\d{1,10}$/.test(amtText) || Number(amtText) < 1 || Number(amtText) > MAX_AMOUNT) return void invalid.push({ row, reason: "Jumlah harus bilangan bulat rupiah tanpa titik atau koma." });
    if (category === "") return void invalid.push({ row, reason: "Kategori kosong." });
    let note = unguard(cell(iNote));
    if ([...note].length > MAX_NOTE) {
      note = [...note].slice(0, MAX_NOTE).join("");
      cut++;
    }
    const id = cell(iId).trim();
    rows.push({ row, date, type: kind === "masuk" ? "in" : "out", category, amt: Number(amtText), note, ts: validTs(cell(iTime).trim()), v2Id: id === "" ? null : id });
  });
  return { ok: true, rows, invalid, cut };
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Stable per account: the same v2 id always maps to the same entry id, and different accounts never collide. */
export function importEntryId(userId: string, v2Id: string): string {
  const b = sha256(new TextEncoder().encode(`kas/import/v1|${userId}|${v2Id}`)).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const fingerprint = (date: string, type: string, catName: string, amt: number, note: string) => `${date}|${type}|${nameKey(catName)}|${amt}|${note}`;

export type PlanRow = { id: string; date: string; content: { amt: number; type: "in" | "out"; cat: string; note: string; ts: string } };
export type Plan = {
  ready: PlanRow[];
  duplicates: number;
  invalid: Invalid[];
  cut: number;
  newCategories: Category[];
  fallback: number;
  income: number;
  expense: number;
  from: string | null;
  to: string | null;
  unreadable: number;
  overLimit: boolean;
};

type PlanInput = { read: Extract<Read, { ok: true }>; cats: Category[]; existing: EntryView[]; userId: string; nowIso: string; newId: () => string; newCatId: () => string };

/** Decides, row by row, what would be saved. Pure: ids and the current time come in as arguments. */
export function planImport(i: PlanInput): Plan {
  const have = new Set(i.existing.map((e) => e.id));
  const printed = new Map<string, number>();
  let unreadable = 0;
  for (const e of i.existing) {
    if (!e.content) {
      unreadable++;
      continue;
    }
    const k = fingerprint(e.occurredOn, e.content.type, i.cats.find((c) => c.id === e.content!.cat)?.name ?? "", e.content.amt, e.content.note);
    printed.set(k, (printed.get(k) ?? 0) + 1);
  }
  const created: Category[] = [];
  let fallback = 0;
  let order = i.cats.reduce((m, c) => Math.max(m, c.order), -1);
  const resolve = (type: "in" | "out", name: string): string => {
    const t = type === "out" ? "out" : "in";
    const found = [...activeFor(i.cats, t), ...created.filter((c) => c.type === type)].find((c) => nameKey(c.name) === nameKey(name));
    if (found) return found.id;
    if (i.cats.length + created.length < MAX_CATEGORIES) {
      const c: Category = { id: i.newCatId(), name: [...name].slice(0, MAX_NAME).join("").trim(), type, archived: false, order: ++order };
      created.push(c);
      return c.id;
    }
    fallback++;
    const list = activeFor(i.cats, t);
    return (list.find((c) => nameKey(c.name) === nameKey(FALLBACK_NAME)) ?? list[0]).id;
  };

  const ready: PlanRow[] = [];
  const seenIds = new Set<string>();
  let duplicates = 0;
  let income = 0;
  let expense = 0;
  for (const r of i.read.rows) {
    let id: string;
    if (r.v2Id !== null) {
      id = importEntryId(i.userId, r.v2Id);
      if (have.has(id) || seenIds.has(id)) {
        duplicates++;
        continue;
      }
      seenIds.add(id);
    } else {
      const k = fingerprint(r.date, r.type, r.category, r.amt, r.note);
      const left = printed.get(k) ?? 0;
      if (left > 0) {
        printed.set(k, left - 1);
        duplicates++;
        continue;
      }
      id = i.newId();
    }
    ready.push({ id, date: r.date, content: { amt: r.amt, type: r.type, cat: resolve(r.type, r.category), note: r.note, ts: r.ts ?? i.nowIso } });
    if (r.type === "in") income += r.amt;
    else expense += r.amt;
  }
  const dates = ready.map((r) => r.date).sort();
  return {
    ready,
    duplicates,
    invalid: i.read.invalid,
    cut: i.read.cut,
    newCategories: created,
    fallback,
    income,
    expense,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    unreadable,
    overLimit: i.existing.length + ready.length > MAX_ENTRIES,
  };
}
