import { describe, expect, it } from "vitest";
import { defaultCategories } from "@/lib/domain/categories";
import { buildCsv } from "@/lib/domain/csv";
import type { EntryView } from "@/lib/domain/history";
import { importEntryId, parseCsv, planImport, readCsv, MAX_ROWS } from "@/lib/domain/import-csv";

const V2 = "tanggal,jenis,kategori,jumlah,catatan,waktu,sumber,langganan,periode,id";
const V3 = "tanggal,jenis,kategori,jumlah,catatan";
let n = 0;
const cats = defaultCategories(() => `c${String(++n).padStart(7, "0")}`.slice(0, 8));
let seq = 0;
const plan = (text: string, existing: EntryView[] = [], user = "u1", c = cats) => {
  const read = readCsv(text);
  if (!read.ok) throw new Error(read.error);
  return planImport({ read, cats: c, existing, userId: user, nowIso: "2026-12-12T05:00:00.000Z", newId: () => `rand-${++seq}`, newCatId: () => `new${String(++seq).padStart(5, "0")}` });
};
const ok = (text: string) => {
  const r = readCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("Import reads v2 and v3 CSV files", () => {
  it("v3 export: every row is recognized", () => {
    const { text } = buildCsv(
      [
        { id: "a", occurredOn: "2026-12-01", content: { amt: 15000, type: "out", cat: cats[0].id, note: "bakso, enak", ts: "2026-12-01T01:00:00Z" } },
        { id: "b", occurredOn: "2026-12-02", content: { amt: 2500000, type: "in", cat: cats[7].id, note: "", ts: "2026-12-02T01:00:00Z" } },
      ],
      cats,
    );
    const r = ok(text);
    expect(r.rows.map((x) => [x.date, x.type, x.amt, x.note])).toEqual([["2026-12-01", "out", 15000, "bakso, enak"], ["2026-12-02", "in", 2500000, ""]]);
    expect(r.invalid).toEqual([]);
  });
  it("v2 export with extra columns: the five required columns are read, waktu and id used", () => {
    const r = ok(`${V2}\n2026-12-20,keluar,Makan,15000,bakso,2026-12-20T05:41:03Z,manual,,,7c1e\n2026-12-05,keluar,Hiburan,54000,,2026-12-05T02:10:44Z,langganan,Netflix,2026-12,9a42\n`);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ v2Id: "7c1e", ts: "2026-12-20T05:41:03.000Z", note: "bakso" });
    expect(r.rows[1].note).toBe("");
  });
  it("columns are matched by name in any order and case", () => {
    const r = ok("Jumlah,CATATAN,tanggal,Kategori,JENIS\r\n500,x,2026-12-01,Makan,Keluar\r\n");
    expect(r.rows[0]).toMatchObject({ amt: 500, note: "x", type: "out" });
  });
  it("Missing column: says which one", () => {
    expect(readCsv("tanggal,jenis,kategori,catatan\n")).toEqual({ ok: false, error: "missing_column", column: "jumlah" });
  });
  it("Empty file", () => expect(readCsv("")).toEqual({ ok: false, error: "empty" }));
  it("Too large: more than 50.000 rows or 5 MiB", () => {
    expect(readCsv(`${V3}\n${"2026-12-01,keluar,Makan,1,\n".repeat(MAX_ROWS + 1)}`)).toEqual({ ok: false, error: "too_many_rows" });
    expect(readCsv("x".repeat(5 * 1024 * 1024 + 1))).toEqual({ ok: false, error: "too_large" });
  });
  it("parser handles quotes, doubled quotes, embedded newlines, BOM and blank lines", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x,1","he said ""hi"""\r\n\r\n"l1\nl2",z\r\n')).toEqual([["a", "b"], ["x,1", 'he said "hi"'], ["l1\nl2", "z"]]);
  });
});

describe("Each row is validated and invalid rows are reported", () => {
  it("Invalid rows are skipped, valid rows still import", () => {
    const r = ok(`${V3}\n2026-12-01,keluar,Makan,100,a\n2026-02-30,keluar,Makan,100,b\n2026-12-02,keluar,Makan,0,c\n2026-12-03,transfer,Makan,5,d\n2026-12-04,masuk,,5,e\n2026-12-05,masuk,Gaji,7,f\n`);
    expect(r.rows.map((x) => x.row)).toEqual([2, 7]);
    expect(r.invalid.map((x) => x.row)).toEqual([3, 4, 5, 6]);
  });
  it("Whole number only: 15.5 and 15.000 are invalid", () => {
    const r = ok(`${V3}\n2026-12-01,keluar,Makan,15.5,a\n2026-12-01,keluar,Makan,15.000,b\n2026-12-01,keluar,Makan,15000,c\n`);
    expect(r.rows).toHaveLength(1);
    expect(r.invalid).toHaveLength(2);
  });
  it("Long note is cut to 200 and counted", () => {
    const r = ok(`${V3}\n2026-12-01,keluar,Makan,5,${"a".repeat(250)}\n`);
    expect(r.rows[0].note).toHaveLength(200);
    expect(r.cut).toBe(1);
  });
});

describe("Formula guards from export are removed on import", () => {
  it("Round trip: =SUM(A1) comes back unchanged", () => {
    const { text } = buildCsv([{ id: "a", occurredOn: "2026-12-01", content: { amt: 1, type: "out", cat: cats[0].id, note: "=SUM(A1)", ts: "2026-12-01T01:00:00Z" } }], cats);
    expect(text).toContain("'=SUM(A1)");
    expect(ok(text).rows[0].note).toBe("=SUM(A1)");
  });
  it("Ordinary apostrophe is kept", () => {
    expect(ok(`${V3}\n2026-12-01,keluar,Makan,1,'oke\n`).rows[0].note).toBe("'oke");
  });
});

describe("Duplicates are not imported twice", () => {
  const file = `${V2}\n2026-12-20,keluar,Makan,15000,bakso,2026-12-20T05:41:03Z,manual,,,7c1e\n2026-12-01,masuk,Gaji,2500000,,2026-12-01T01:05:12Z,manual,,,0b6f\n`;
  const asExisting = (p: ReturnType<typeof plan>): EntryView[] => p.ready.map((r) => ({ id: r.id, occurredOn: r.date, content: r.content }));
  it("Same file twice: every row is a duplicate the second time", () => {
    const first = plan(file);
    expect(first.ready).toHaveLength(2);
    const second = plan(file, asExisting(first));
    expect([second.ready.length, second.duplicates]).toEqual([0, 2]);
  });
  it("Same id twice inside one file imports once", () => {
    const p = plan(`${V2}\n2026-12-20,keluar,Makan,1,a,,,,,same\n2026-12-20,keluar,Makan,1,a,,,,,same\n`);
    expect([p.ready.length, p.duplicates]).toEqual([1, 1]);
  });
  it("Rows without id: each existing record matches at most one row", () => {
    const existing: EntryView[] = [{ id: "e1", occurredOn: "2026-12-20", content: { amt: 15000, type: "out", cat: cats[0].id, note: "bakso", ts: "t" } }];
    const p = plan(`${V3}\n2026-12-20,keluar,makan,15000,bakso\n2026-12-20,keluar,Makan,15000,bakso\n`, existing);
    expect([p.ready.length, p.duplicates]).toEqual([1, 1]);
  });
  it("Unreadable records are counted", () => {
    expect(plan(`${V3}\n2026-12-20,keluar,Makan,1,a\n`, [{ id: "x", occurredOn: "2026-12-01", content: null }]).unreadable).toBe(1);
  });
  it("No collision across accounts", () => {
    expect(importEntryId("u1", "7c1e")).not.toBe(importEntryId("u2", "7c1e"));
    expect(importEntryId("u1", "7c1e")).toBe(importEntryId("u1", "7c1e"));
    expect(importEntryId("u1", "7c1e")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("Categories are mapped by name", () => {
  it("Existing category: matched ignoring case and spaces, none created", () => {
    const p = plan(`${V3}\n2026-12-20,keluar, makan ,1,a\n`);
    expect(p.ready[0].content.cat).toBe(cats.find((c) => c.name === "Makan")!.id);
    expect(p.newCategories).toEqual([]);
  });
  it("New category: created once for all rows using it, with the right type", () => {
    const p = plan(`${V3}\n2026-12-20,keluar,Kopi,1,a\n2026-12-21,keluar,kopi,2,b\n2026-12-22,masuk,Kopi,3,c\n`);
    expect(p.newCategories.map((c) => [c.name, c.type])).toEqual([["Kopi", "out"], ["Kopi", "in"]]);
    expect(p.ready[0].content.cat).toBe(p.ready[1].content.cat);
    expect(p.ready[2].content.cat).not.toBe(p.ready[0].content.cat);
  });
  it("Too many categories: the rest go to Lainnya", () => {
    const names = Array.from({ length: 30 }, (_, k) => `Baru${k}`);
    const p = plan(`${V3}\n${names.map((nm) => `2026-12-20,keluar,${nm},1,`).join("\n")}\n`);
    expect(cats.length + p.newCategories.length).toBe(30);
    expect(p.fallback).toBe(30 - p.newCategories.length);
    expect(p.ready.at(-1)!.content.cat).toBe(cats.find((c) => c.name === "Lainnya" && c.type === "out")!.id);
  });
});

describe("Imported rows are real records", () => {
  it("Row content, totals, range, and the v2 subscription row stays an ordinary expense", () => {
    const p = plan(`${V2}\n2026-12-01,masuk,Gaji,2500000,,2026-12-01T01:05:12Z,manual,,,0b6f\n2026-12-05,keluar,Hiburan,54000,,,langganan,Netflix,2026-12,9a42\n`);
    expect([p.income, p.expense, p.from, p.to]).toEqual([2500000, 54000, "2026-12-01", "2026-12-05"]);
    expect(p.ready[1].content).toEqual({ amt: 54000, type: "out", cat: cats.find((c) => c.name === "Hiburan")!.id, note: "", ts: "2026-12-12T05:00:00.000Z" });
    expect(p.ready[0].content.ts).toBe("2026-12-01T01:05:12.000Z");
  });
});

describe("Imports use the normal save path and respect limits", () => {
  it("Account limit: over 50.000 records is flagged", () => {
    const existing = Array.from({ length: 49_990 }, (_, k): EntryView => ({ id: `e${k}`, occurredOn: "2026-12-01", content: null }));
    const rows = Array.from({ length: 20 }, (_, k) => `2026-12-01,keluar,Makan,${k + 1},`).join("\n");
    expect(plan(`${V3}\n${rows}\n`, existing).overLimit).toBe(true);
    expect(plan(`${V3}\n${rows}\n`).overLimit).toBe(false);
  });
});
