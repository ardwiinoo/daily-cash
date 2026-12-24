// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultCategories } from "@/lib/domain/categories";
import { buildCsv, HEADER, textCell } from "@/lib/domain/csv";
import { filterEntries, groupByDay, type EntryView } from "@/lib/domain/history";
import { backoffSeconds, classify, enqueue, ordered, type Queue } from "@/lib/domain/queue";

let k = 0;
const cats = defaultCategories(() => `c${String(++k).padStart(7, "0")}`);
const cat = (name: string) => cats.find((c) => c.name === name)!.id;
const e = (id: string, occurredOn: string, type: "in" | "out", amt: number, c: string, note = "", ts = `${occurredOn}T05:00:00.000Z`): EntryView => ({
  id,
  occurredOn,
  content: { amt, type, cat: cat(c), note, ts },
});

describe("History grouped by day", () => {
  const list = [e("a", "2026-12-18", "out", 5000, "Makan"), e("b", "2026-12-20", "out", 15000, "Makan", "", "2026-12-20T03:00:00.000Z"), e("c", "2026-12-20", "in", 100000, "Gaji", "", "2026-12-20T09:00:00.000Z")];
  it("Grouping and order: newest day first, newest entry first", () => {
    const g = groupByDay(list);
    expect(g.map((x) => x.date)).toEqual(["2026-12-20", "2026-12-18"]);
    expect(g[0].entries.map((x) => x.id)).toEqual(["c", "b"]);
  });
  it("Day totals: expenses and income separately", () => {
    const day = [...list, e("d", "2026-12-20", "out", 20000, "Makan")];
    const g = groupByDay(day)[0];
    expect(g.expense).toBe(35000);
    expect(g.income).toBe(100000);
  });
  it("Unreadable entries are listed but never counted", () => {
    const g = groupByDay([...list, { id: "x", occurredOn: "2026-12-20", content: null }])[0];
    expect(g.entries.some((x) => x.id === "x")).toBe(true);
    expect(g.expense).toBe(15000);
  });
});

describe("Search and filters on the device", () => {
  const all = [
    e("1", "2026-12-20", "out", 15000, "Makan", "Bakso Pak Joko"),
    e("2", "2026-12-19", "out", 40000, "Transport", "ojek"),
    e("3", "2026-11-30", "out", 15000, "Makan", "nasi"),
    e("4", "2026-12-01", "in", 2500000, "Gaji", ""),
    { id: "u", occurredOn: "2026-12-02", content: null } as EntryView,
  ];
  const ids = (f: Parameters<typeof filterEntries>[1]) => filterEntries(all, f, cats).map((x) => x.id);
  it("Search by note, case-insensitive", () => expect(ids({ query: "bakso" })).toEqual(["1"]));
  it("Search by category name", () => expect(ids({ query: "transp" })).toEqual(["2"]));
  it("Search by amount with or without dots", () => {
    expect(ids({ query: "15.000" })).toEqual(["1", "3"]);
    expect(ids({ query: "15000" })).toEqual(["1", "3"]);
  });
  it("Combined filters: type, category, and range", () => {
    expect(ids({ type: "out", cat: cat("Makan"), from: "2026-12-01", to: "2026-12-31" })).toEqual(["1"]);
  });
  it("Unreadable entries only show when nothing is searched or filtered", () => {
    expect(ids({})).toContain("u");
    expect(ids({ type: "all" })).toContain("u");
    expect(ids({ query: "a" })).not.toContain("u");
  });
});

describe("CSV export on the device", () => {
  const rows = [e("1", "2026-12-20", "out", 15000, "Makan", "bakso"), e("2", "2026-12-01", "in", 2500000, "Gaji", "")];
  it("Header and rows, BOM, CRLF, ordered by date", () => {
    const { text, skipped } = buildCsv(rows, cats);
    expect(text).toBe(`\uFEFF${HEADER}\r\n2026-12-01,masuk,Gaji,2500000,\r\n2026-12-20,keluar,Makan,15000,bakso\r\n`);
    expect(skipped).toBe(0);
    expect(HEADER).toBe("tanggal,jenis,kategori,jumlah,catatan");
  });
  it("Quoting: comma, quote, and line break", () => {
    expect(textCell('a,b')).toBe('"a,b"');
    expect(textCell('he said "hi"')).toBe('"he said ""hi"""');
    expect(textCell("baris\nbaru")).toBe('"baris\nbaru"');
    expect(textCell("polos")).toBe("polos");
  });
  it("Unreadable entries: left out and counted", () => {
    const { text, skipped } = buildCsv([...rows, { id: "x", occurredOn: "2026-12-05", content: null }, { id: "y", occurredOn: "2026-12-06", content: null }], cats);
    expect(skipped).toBe(2);
    expect(text.split("\r\n").filter(Boolean)).toHaveLength(3);
  });
  it("archived category names still export", () => {
    const withArchived = cats.map((c) => (c.name === "Makan" ? { ...c, archived: true } : c));
    expect(buildCsv(rows, withArchived).text).toContain("keluar,Makan,");
  });
});

describe("Formula injection protection", () => {
  it("Formula note is prefixed and quoted", () => {
    expect(textCell('=HYPERLINK("http://evil.example","x")')).toBe(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
  });
  it("Each trigger character: = + - @ tab carriage return", () => {
    for (const ch of ["=", "+", "-", "@", "\t", "\r"]) expect(textCell(`${ch}x`).replace(/^"/, "").startsWith(`'${ch}`)).toBe(true);
  });
  it("Harmless text is untouched, and numbers are never altered", () => {
    expect(textCell("makan siang - bakso")).toBe("makan siang - bakso");
    const { text } = buildCsv([e("1", "2026-12-20", "out", 15000, "Makan", "-minus")], cats);
    expect(text).toContain("2026-12-20,keluar,Makan,15000,'-minus");
  });
});

describe("One pending operation per entry", () => {
  const put = (id: string, ts: number, isNew = true, ct = "AAAA") => ({ id, kind: "put" as const, occurredOn: "2026-12-20", keyVersion: 1, ciphertext: ct, ts, isNew });
  it("Edit replaces create and keeps it new", () => {
    let q: Queue = enqueue({}, put("a", 1, true, "one"));
    q = enqueue(q, put("a", 2, false, "two"));
    expect(Object.keys(q)).toEqual(["a"]);
    expect(q.a.ciphertext).toBe("two");
    expect(q.a.isNew).toBe(true);
  });
  it("Create then delete removes both", () => {
    const q = enqueue(enqueue({}, put("a", 1)), { id: "a", kind: "delete", ts: 2 });
    expect(q).toEqual({});
  });
  it("Delete of a known entry stays queued, and a restore replaces it by an update", () => {
    let q = enqueue({}, { id: "a", kind: "delete", ts: 1 });
    expect(q.a.kind).toBe("delete");
    q = enqueue(q, put("a", 2, false));
    expect(q.a.kind).toBe("put");
    expect(q.a.isNew).toBe(false);
  });
  it("Queue holds no plaintext: only ids, dates, base64 ciphertext", () => {
    const q = enqueue({}, put("a", 1, true, "b3BhcXVl"));
    expect(Object.keys(q.a).sort()).toEqual(["ciphertext", "id", "isNew", "keyVersion", "kind", "occurredOn", "ts"]);
  });
  it("orders operations by time", () => {
    const q = enqueue(enqueue({}, put("b", 2)), put("a", 1));
    expect(ordered(q).map((o) => o.id)).toEqual(["a", "b"]);
  });
});

describe("Replay is idempotent and ordered (rules)", () => {
  it("2xx removes, network error 5xx and 429 keep, other 4xx drop", () => {
    expect([200, 201, 204].map(classify)).toEqual(["remove", "remove", "remove"]);
    expect([0, 401, 429, 500, 503].map(classify)).toEqual(["keep", "keep", "keep", "keep", "keep"]);
    expect([400, 404, 409, 413].map(classify)).toEqual(["drop", "drop", "drop", "drop"]);
  });
  it("backoff 5, 15, 60, then 60", () => {
    expect([0, 1, 2, 3, 9].map(backoffSeconds)).toEqual([5, 15, 60, 60, 60]);
  });
});
