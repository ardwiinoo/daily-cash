// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultCategories } from "@/lib/domain/categories";
import { barShare, dayTicks, donutArcs, slotAt } from "@/lib/domain/chart";
import type { EntryView } from "@/lib/domain/history";
import { COLORS, sliceTones, type Tone } from "@/lib/domain/look";
import { balance, biggest, categoryShares, dailySeries, monthlySeries, monthTotals, unreadableCount } from "@/lib/domain/summary";

let k = 0;
const cats = defaultCategories(() => `c${String(++k).padStart(7, "0")}`);
const cat = (n: string) => cats.find((c) => c.name === n)!.id;
let n = 0;
const e = (date: string, type: "in" | "out", amt: number, c: string, extra: Partial<NonNullable<EntryView["content"]>> = {}): EntryView => ({
  id: `e${++n}`,
  occurredOn: date,
  content: { amt, type, cat: cat(c), note: "", ts: `${date}T05:00:00.000Z`, ...extra },
});
const unreadable = (date: string): EntryView => ({ id: `u${++n}`, occurredOn: date, content: null });

describe("Summary counts real records only", () => {
  it("Pending subscription is not spending: only entries are summed", () => {
    const list = [e("2026-12-03", "out", 600000, "Makan")];
    expect(monthTotals(list, "2026-12").expense).toBe(600000);
    expect(categoryShares(list, cats, "2026-12").total).toBe(600000);
  });
  it("Paid subscription counts under its category in the month of the record date", () => {
    const list = [e("2026-12-12", "out", 186000, "Tagihan", { sub: { id: "netflix1", period: "2026-12" } })];
    expect(monthTotals(list, "2026-12").expense).toBe(186000);
    expect(categoryShares(list, cats, "2026-12").slices[0].name).toBe("Tagihan");
    expect(monthTotals(list, "2026-11").expense).toBe(0);
  });
  it("Unreadable entries are excluded and counted", () => {
    const list = [e("2026-12-03", "out", 1000, "Makan"), unreadable("2026-12-03"), unreadable("2026-12-04")];
    expect(monthTotals(list, "2026-12").expense).toBe(1000);
    expect(balance(list)).toBe(-1000);
    expect(unreadableCount(list)).toBe(2);
  });
});

describe("Month cards and balance", () => {
  const list = [e("2026-12-01", "in", 5000000, "Gaji"), e("2026-12-05", "out", 1250000, "Makan"), e("2026-11-10", "in", 1000000, "Gaji")];
  it("Month figures", () => {
    expect(monthTotals(list, "2026-12")).toEqual({ income: 5000000, expense: 1250000, diff: 3750000 });
  });
  it("Balance spans months", () => {
    expect(balance(list)).toBe(1000000 + 3750000);
  });
  it("Negative difference stays negative", () => {
    expect(monthTotals([e("2026-12-01", "out", 500, "Makan")], "2026-12").diff).toBe(-500);
  });
});

describe("Category donut", () => {
  it("Slices and legend: percentages", () => {
    const s = categoryShares([e("2026-12-01", "out", 300000, "Makan"), e("2026-12-02", "out", 100000, "Transport")], cats, "2026-12");
    expect(s.slices.map((x) => [x.name, x.pct])).toEqual([["Makan", 75], ["Transport", 25]]);
  });
  it("More than six categories: the five largest and one combined slice", () => {
    const names = ["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya", "Gaji"];
    const list = names.map((nm, i) => e("2026-12-01", "out", (8 - i) * 1000, nm));
    const s = categoryShares(list, cats, "2026-12");
    expect(s.slices).toHaveLength(6);
    expect(s.slices[5]).toMatchObject({ name: "Lainnya gabungan", combined: true, amount: 3000 + 2000 + 1000 });
    expect(s.slices.reduce((a, b) => a + b.amount, 0)).toBe(s.total);
  });
  it("Exactly six categories are all shown", () => {
    const list = ["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan"].map((nm) => e("2026-12-01", "out", 1000, nm));
    expect(categoryShares(list, cats, "2026-12").slices.some((x) => x.combined)).toBe(false);
  });
  it("Archived or missing category: archived keeps its name, unknown ids become Tanpa kategori", () => {
    const archived = cats.map((c) => (c.name === "Hiburan" ? { ...c, archived: true } : c));
    const list = [e("2026-12-01", "out", 1000, "Hiburan"), { ...e("2026-12-02", "out", 2000, "Makan"), content: { amt: 2000, type: "out" as const, cat: "gone0000", note: "", ts: "2026-12-02T05:00:00.000Z" } }, { ...e("2026-12-03", "out", 500, "Makan"), content: { amt: 500, type: "out" as const, cat: "gone1111", note: "", ts: "2026-12-03T05:00:00.000Z" } }];
    const s = categoryShares(list, archived, "2026-12");
    expect(s.slices.map((x) => [x.name, x.amount])).toEqual([["Tanpa kategori", 2500], ["Hiburan", 1000]]);
  });
  it("No expenses: total zero and no slices", () => {
    expect(categoryShares([e("2026-12-01", "in", 1000, "Gaji")], cats, "2026-12")).toEqual({ total: 0, slices: [] });
  });
  it("Income is never in the donut", () => {
    expect(categoryShares([e("2026-12-01", "in", 1000, "Gaji")], cats, "2026-12").total).toBe(0);
  });
});

describe("Daily bars and six-month comparison", () => {
  it("Daily bars: one entry per day of the month with the right sums", () => {
    const d = dailySeries([e("2026-12-03", "out", 15000, "Makan"), e("2026-12-05", "out", 40000, "Makan"), e("2026-12-05", "out", 1000, "Makan")], "2026-12");
    expect(d).toHaveLength(31);
    expect([d[2].expense, d[4].expense, d[3].expense]).toEqual([15000, 41000, 0]);
    expect(dailySeries([], "2028-02")).toHaveLength(29);
  });
  it("Six months: July to December, empty months are zero", () => {
    const m = monthlySeries([e("2026-12-01", "out", 100, "Makan"), e("2026-07-01", "in", 900, "Gaji")], "2026-12");
    expect(m.map((x) => x.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(m[0]).toEqual({ month: "2026-07", income: 900, expense: 0 });
    expect(m[1]).toEqual({ month: "2026-08", income: 0, expense: 0 });
  });
  it("Six months across a year boundary", () => {
    expect(monthlySeries([], "2027-02").map((x) => x.month)[0]).toBe("2026-09");
  });
});

describe("Biggest spending", () => {
  it("Biggest category and day", () => {
    const list = [e("2026-12-03", "out", 180000, "Makan"), e("2026-12-05", "out", 120000, "Makan"), e("2026-12-05", "out", 10000, "Transport")];
    expect(biggest(list, cats, "2026-12")).toEqual({ category: { name: "Makan", amount: 300000 }, day: { date: "2026-12-03", amount: 180000 } });
  });
  it("Ties go to the earlier day", () => {
    const list = [e("2026-12-09", "out", 100, "Makan"), e("2026-12-04", "out", 100, "Makan")];
    expect(biggest(list, cats, "2026-12")!.day.date).toBe("2026-12-04");
  });
  it("Nothing to show: null", () => {
    expect(biggest([e("2026-12-03", "in", 100, "Gaji")], cats, "2026-12")).toBeNull();
  });
});

describe("Chart geometry", () => {
  it("Donut: arcs cover the circle in order and a zero value has no path", () => {
    const arcs = donutArcs([75, 25, 0], 50, 50, 40, 25);
    expect(arcs[0].start).toBe(0);
    expect(arcs[0].end).toBeCloseTo(Math.PI * 1.5, 6);
    expect(arcs[1].end).toBeCloseTo(Math.PI * 2, 6);
    expect(arcs[2].path).toBe("");
    expect(arcs[0].path.startsWith("M ")).toBe(true);
  });
  it("Donut: a single slice is a full ring", () => {
    const a = donutArcs([500], 50, 50, 40, 25);
    expect(a).toHaveLength(1);
    expect(a[0].end).toBeCloseTo(Math.PI * 2, 6);
    expect(a[0].path.split("M ").length - 1).toBe(2); // outer and inner circles
  });
  it("Donut: all zero gives nothing", () => {
    expect(donutArcs([0, 0], 50, 50, 40, 25)).toEqual([]);
  });
  it("Small amount next to a large one: still at least 2 of 128px, proportional otherwise, and zero has no bar", () => {
    expect(barShare(1000, 12_500_000) * 128).toBeGreaterThanOrEqual(2);
    expect(barShare(50, 100)).toBeCloseTo(barShare(100, 100) / 2, 6);
    expect(barShare(100, 100)).toBeLessThanOrEqual(1);
    expect([barShare(0, 100), barShare(0, 0)]).toEqual([0, 0]);
  });
  it("Bar values can be read directly: the nearest place for a position, never outside", () => {
    expect(slotAt(0, 310, 31)).toBe(0);
    expect(slotAt(45, 310, 31)).toBe(4);
    expect([slotAt(-20, 310, 31), slotAt(999, 310, 31)]).toEqual([0, 30]);
  });
  it("Bars have a scale and labels: the last day of 28 to 31 is labelled", () => {
    for (const n of [28, 29, 30, 31]) expect(dayTicks(n)).toEqual([1, 8, 15, 22, n]);
  });
});

describe("A category keeps its color", () => {
  const list = (colors: Record<string, Tone> = {}) => ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((id, i) => ({ id, name: id, type: "out" as const, order: i, archived: false, color: colors[id] }));
  const of = (colors: Record<string, Tone>, ...ids: string[]) => sliceTones(ids.map((id) => ({ id })), list(colors));
  it("Rank changes: the same color whatever the order of the slices", () => {
    expect(of({}, "a", "c")).toEqual([COLORS[0], COLORS[2]]);
    expect(of({}, "c", "a")).toEqual([COLORS[2], COLORS[0]]);
  });
  it("Two categories with the same default color: the later one gets the next free color", () => {
    expect(of({}, "i", "a", "b")).toEqual([COLORS[2], COLORS[0], COLORS[1]]);
  });
  it("A chosen color always wins, also twice; a default color makes room for it", () => {
    expect(of({ b: "mint", c: "mint" }, "a", "b", "c")).toEqual([COLORS[1], "mint", "mint"]);
  });
  it("The combined slice and entries without a category have their own colors", () => {
    expect(sliceTones([{ id: "a" }, { id: null }, { id: null, combined: true }], list())).toEqual([COLORS[0], "none", "rest"]);
  });
});
