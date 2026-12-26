import { addDays, isRealDate } from "./dates";
import { MAX_AMOUNT } from "./money";

/** What a model read from a receipt, after every field has been checked. Its raw answer never goes further than this file. */
export type Confidence = "tinggi" | "sedang" | "rendah";
export type Receipt = { total: number; tanggal: string | null; toko: string; keyakinan: Confidence };
/** "garbled": not in the agreed form. "unreadable": in the form, but without a usable total. */
export type Answer = { kind: "read"; value: Receipt } | { kind: "unreadable" } | { kind: "garbled" };

export const MAX_SHOP = 60;

const inRange = (n: number) => (Number.isSafeInteger(n) && n > 0 && n <= MAX_AMOUNT ? n : null);

/** Whole rupiah from a number or an Indonesian (or English) looking text. Anything doubtful is null, never a guess. */
export function readTotal(v: unknown): number | null {
  if (typeof v === "number") return inRange(v);
  if (typeof v !== "string" || v.length > 40) return null;
  const s = v.replace(/\s/g, "").replace(/^(rp|idr)\.?/i, "").replace(/[.,]?-$/, "");
  const m = /^(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)([.,]00?)?$/.exec(s);
  if (!m) return null;
  // "1.234.00": the same sign cannot separate both thousands and cents.
  if (m[2] && m[1].includes(m[2][0])) return null;
  return inRange(Number(m[1].replace(/[.,]/g, "")));
}

/** A real date up to tomorrow. Dates with the day first are how receipts here are printed. */
export function readDate(v: unknown, today: string): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  let d = s;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s);
  if (m) d = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isRealDate(d) && d <= addDays(today, 1) ? d : null;
}

/** One line of plain text: no control, invisible, or direction-changing characters. */
export function readShop(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.slice(0, 500).normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  return [...s].slice(0, MAX_SHOP).join("").trim();
}

/** The whole answer must be one JSON object, at most wrapped in one code fence. Unknown fields are dropped. */
export function readAnswer(text: string, today: string): Answer {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text.trim());
  // An unquoted 15.000 is valid JSON for fifteen. Quoting it keeps the digits as they were written.
  const body = (fenced ? fenced[1] : text).replace(/("total"\s*:\s*)(\d+\.\d+)(?=\s*[,}])/, '$1"$2"');
  let o: unknown;
  try {
    o = JSON.parse(body);
  } catch {
    return { kind: "garbled" };
  }
  if (typeof o !== "object" || o === null || Array.isArray(o) || !Object.hasOwn(o, "total")) return { kind: "garbled" };
  const r = o as Record<string, unknown>;
  const total = readTotal(r.total);
  if (total === null) return { kind: "unreadable" };
  const sure = r.keyakinan === "tinggi" || r.keyakinan === "sedang" ? r.keyakinan : "rendah";
  return { kind: "read", value: { total, tanggal: readDate(r.tanggal, today), toko: readShop(r.toko), keyakinan: sure } };
}
