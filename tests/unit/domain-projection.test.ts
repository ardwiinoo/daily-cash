// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { EntryView } from "@/lib/domain/history";
import { balanceHistory, perYear, project, stepPath, type Point } from "@/lib/domain/projection";
import { skipKey, subEntryId, type Subscription } from "@/lib/domain/subscriptions";

const sub = (o: Partial<Subscription> = {}): Subscription => ({ id: "aaaaaaaa", name: "Uji", amt: 100_000, cycle: "monthly", day: 5, start: "2026-12-01", cat: "c1", ...o });
const paidFor = (s: Subscription, ...periods: string[]) => new Map(periods.map((p) => [subEntryId(s.id, p), s.amt]));
const on = (points: Point[], date: string) => points.filter((p) => p.date <= date).at(-1)!.value;
const TODAY = "2026-12-25";
let n = 0;
const e = (occurredOn: string, type: "in" | "out", amt: number): EntryView => ({ id: `e${++n}`, occurredOn, content: { amt, type, cat: "c1", note: "", ts: `${occurredOn}T05:00:00.000Z` } });

describe("Subscriptions are shown as a balance line", () => {
  it("Steps on the due dates", () => {
    const s = sub();
    const p = project(1_000_000, [s], {}, paidFor(s, "2026-12"), TODAY, 12);
    expect(on(p, "2027-01-04")).toBe(1_000_000);
    expect(on(p, "2027-01-05")).toBe(900_000);
    expect(on(p, "2027-06-30")).toBe(400_000);
    expect(p.at(-1)!.date).toBe("2027-12-25");
  });
  it("Yearly subscription: one step in its month", () => {
    const s = sub({ cycle: "yearly", month: 3, amt: 1_200_000, start: "2026-01-01" });
    const p = project(2_000_000, [s], {}, new Map(), TODAY, 12);
    expect(p.map((x) => x.value)).toEqual([2_000_000, 800_000, 800_000]);
    expect(p[1].date).toBe("2027-03-05");
  });
  it("Skipped month: no step in January", () => {
    const s = sub();
    const p = project(1_000_000, [s], { [skipKey(s.id, "2027-01")]: true }, paidFor(s, "2026-12"), TODAY, 6);
    expect(on(p, "2027-01-31")).toBe(1_000_000);
    expect(on(p, "2027-02-05")).toBe(900_000);
  });
  it("Overdue charge: starts below the balance of today", () => {
    expect(project(1_000_000, [sub({ amt: 50_000 })], {}, new Map(), TODAY, 6)[0]).toEqual({ date: TODAY, value: 950_000 });
  });
  it("Day 31 falls on the last day of short months; an ended subscription stops; the value may become negative", () => {
    const p = project(150_000, [sub({ day: 31, until: "2027-02-28" })], {}, new Map(), TODAY, 6);
    expect(p.map((x) => [x.date, x.value])).toEqual([[TODAY, 150_000], ["2026-12-31", 50_000], ["2027-01-31", -50_000], ["2027-02-28", -150_000], ["2027-06-25", -150_000]]);
  });
  it("The past is the real balance: older entries count, later ones and unreadable ones do not", () => {
    const list = [e("2026-01-01", "in", 500), e("2026-10-10", "out", 200), e("2026-10-10", "in", 50), e("2026-12-26", "in", 9), { id: "x", occurredOn: "2026-11-01", content: null }];
    expect(balanceHistory(list, "2026-09-25", TODAY)).toEqual([{ date: "2026-09-25", value: 500 }, { date: "2026-10-10", value: 350 }, { date: TODAY, value: 350 }]);
  });
  it("The line stays flat until the next change", () => {
    expect(stepPath([{ date: "2026-12-01", value: 100 }, { date: "2026-12-06", value: 50 }, { date: "2026-12-11", value: 0 }], "2026-12-01", "2026-12-11", 0, 100)).toBe("M0 0H50V50H100V100");
  });
});

describe("The effect is visible before saving", () => {
  it("Cost per year", () => {
    expect(perYear({ amt: 65_000, cycle: "monthly" })).toBe(780_000);
    expect(perYear({ amt: 65_000, cycle: "yearly" })).toBe(65_000);
  });
});
