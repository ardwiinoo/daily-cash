// @vitest-environment node
import { describe, expect, it } from "vitest";
import { alertKey, checkAfterSave, cleanAlerts, cleanTargets, figures, levelsReached, warningText } from "@/lib/domain/budget";
import type { EntryView } from "@/lib/domain/history";
import { subEntryId, type Subscription } from "@/lib/domain/subscriptions";
import { defaultVault, parseVault } from "@/lib/domain/vault-model";

let n = 0;
const entry = (date: string, amt: number, sub?: { id: string; period: string }): EntryView => ({
  id: `e${++n}`,
  occurredOn: date,
  content: { amt, type: "out", cat: "cat00001", note: "", ts: `${date}T05:00:00.000Z`, ...(sub ? { sub } : {}) },
});
const sub = (over: Partial<Subscription> & { id: string; amt: number }): Subscription => ({ name: "S", cycle: "monthly", day: 20, start: "2026-12-01", cat: "cat00001", ...over });
const NONE = new Map<string, number>();

/** The worked example of the PRD: T 3.000.000, V 600.000, S 186.000, M 99.000 on 12 December. */
function example() {
  const paidSub = sub({ id: "netflix1", amt: 186000, day: 3 });
  const m1 = sub({ id: "pending1", amt: 59000, day: 20 });
  const m2 = sub({ id: "pending2", amt: 40000, day: 25 });
  const paid = new Map([[subEntryId("netflix1", "2026-12"), 186000]]);
  return {
    entries: [entry("2026-12-02", 400000), entry("2026-12-08", 200000), entry("2026-12-12", 186000, { id: "netflix1", period: "2026-12" })],
    subs: [paidSub, m1, m2],
    skips: {},
    paid,
    target: 3000000,
    month: "2026-12",
    today: "2026-12-12",
  };
}

describe("Used amount counts real expenses only", () => {
  it("Used amount is V plus S, and pending is left out", () => {
    const f = figures(example());
    expect([f.V, f.S, f.used, f.M]).toEqual([600000, 186000, 786000, 99000]);
  });
  it("Pending is shown, not spent: M is separate and used does not change with it", () => {
    const base = example();
    const withoutPending = figures({ ...base, subs: [base.subs[0]] });
    expect(figures(base).used).toBe(withoutPending.used);
    expect(figures(base).M).toBe(99000);
  });
  it("A past month has no pending figure, allowance, or projection", () => {
    const f = figures({ ...example(), month: "2026-11" });
    expect([f.M, f.allowance, f.projection]).toEqual([0, null, null]);
  });
});

describe("Daily allowance reserves pending subscriptions", () => {
  it("Worked example: 105.750", () => {
    expect(figures(example()).allowance).toBe(105750);
  });
  it("Never negative", () => {
    expect(figures({ ...example(), target: 500000 }).allowance).toBe(0);
  });
  it("Last day of the month: the divisor is 1", () => {
    const f = figures({ ...example(), today: "2026-12-31", entries: [entry("2026-12-02", 100000)], subs: [], paid: NONE, target: 1000000 });
    expect(f.allowance).toBe(900000);
  });
  it("No target: no allowance", () => {
    expect(figures({ ...example(), target: 0 }).allowance).toBeNull();
  });
});

describe("End-of-month projection", () => {
  it("Worked example: 1.835.000", () => {
    expect(figures(example()).projection).toBe(1835000);
  });
  it("Early in the month: no projection before day 5", () => {
    expect(figures({ ...example(), today: "2026-12-04" }).projection).toBeNull();
    expect(figures({ ...example(), today: "2026-12-05" }).projection).not.toBeNull();
  });
  it("Subscriptions are not doubled: a paid one is added once, through S", () => {
    const f = figures({ ...example(), today: "2026-12-05", entries: [entry("2026-12-02", 100000), entry("2026-12-02", 186000, { id: "netflix1", period: "2026-12" })] });
    expect(f.projection).toBe(Math.round((100000 / 5) * 31) + 186000 + f.M);
  });
  it("No variable spending: no projection", () => {
    expect(figures({ ...example(), entries: [] }).projection).toBeNull();
  });
});

describe("Warnings at 80 and 100 percent, once per month", () => {
  const targets = { target: 3000000, catTargets: {} };
  it("Crossing 80 percent: one toast and the key is recorded", () => {
    const r = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 2450000 }, alerts: {}, projection: null });
    expect(r.toast).toEqual({ scope: "all", level: 80 });
    expect(r.record).toEqual(["2026-12:all:80"]);
  });
  it("Not repeated: between 80 and 100 percent once recorded", () => {
    const r = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 2700000 }, alerts: { "2026-12:all:80": true }, projection: null });
    expect(r).toEqual({ toast: null, record: [] });
  });
  it("Jumping past both levels: only the 100% toast, both recorded", () => {
    const r = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 3150000 }, alerts: {}, projection: null });
    expect(r.toast).toEqual({ scope: "all", level: 100 });
    expect(r.record.sort()).toEqual(["2026-12:all:100", "2026-12:all:80"]);
  });
  it("New month: the same level warns again because the key has the month", () => {
    const alerts = { "2026-12:all:80": true as const };
    expect(checkAfterSave({ month: "2027-01", targets, usedByScope: { all: 2500000 }, alerts, projection: null }).toast).toEqual({ scope: "all", level: 80 });
  });
  it("Exactly 80 percent and exactly 100 percent count", () => {
    expect(levelsReached(2400000, 3000000, "2026-12", "all", {}).map((w) => w.level)).toEqual([80]);
    expect(levelsReached(3000000, 3000000, "2026-12", "all", {}).map((w) => w.level)).toEqual([100, 80]);
    expect(levelsReached(2399999, 3000000, "2026-12", "all", {})).toEqual([]);
  });
  it("A category target warns on its own, and the monthly target wins when both cross at once", () => {
    const t = { target: 1000000, catTargets: { makan001: 100000 } };
    const only = checkAfterSave({ month: "2026-12", targets: t, usedByScope: { all: 100000, makan001: 90000 }, alerts: {}, projection: null });
    expect(only.toast).toEqual({ scope: "makan001", level: 80 });
    const both = checkAfterSave({ month: "2026-12", targets: t, usedByScope: { all: 850000, makan001: 90000 }, alerts: {}, projection: null });
    expect(both.toast).toEqual({ scope: "all", level: 80 });
    expect(both.record.sort()).toEqual(["2026-12:all:80", "2026-12:makan001:80"]);
  });
  it("No target: no warning", () => {
    expect(checkAfterSave({ month: "2026-12", targets: { target: 0, catTargets: {} }, usedByScope: { all: 999 }, alerts: {}, projection: 5 })).toEqual({ toast: null, record: [] });
  });
  it("Wording is gentle", () => {
    expect(warningText({ scope: "all", level: 80 })).toBe("Sudah sekitar 80% dari targetmu bulan ini.");
    expect(warningText({ scope: "all", level: 100 })).toContain("Tidak apa-apa");
    expect(warningText({ scope: "makan001", level: 80 }, "Makan")).toBe("Sudah sekitar 80% dari target Makan bulan ini.");
    expect(warningText("projection")).toContain("Cek pelan-pelan ya.");
  });
  it("Projection note once: only without a threshold warning, then recorded", () => {
    const first = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 1000000 }, alerts: {}, projection: 3500000 });
    expect(first).toEqual({ toast: "projection", record: ["2026-12:all:proj"] });
    const again = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 1100000 }, alerts: { [alertKey("2026-12", "all", "proj")]: true }, projection: 3600000 });
    expect(again.toast).toBeNull();
    const withThreshold = checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 2500000 }, alerts: {}, projection: 3600000 });
    expect(withThreshold.toast).toEqual({ scope: "all", level: 80 });
    expect(withThreshold.record).not.toContain("2026-12:all:proj");
  });
  it("Projection below the target gives no note", () => {
    expect(checkAfterSave({ month: "2026-12", targets, usedByScope: { all: 100 }, alerts: {}, projection: 2000000 }).toast).toBeNull();
  });
});

describe("Budget figures are pure and testable", () => {
  it("Deterministic: the same inputs twice give the same outputs and nothing is mutated", () => {
    const input = example();
    const before = JSON.stringify(input.entries);
    expect(figures(input)).toEqual(figures(input));
    expect(JSON.stringify(input.entries)).toBe(before);
  });
});

describe("Targets live in the vault", () => {
  it("Sanitises targets: invalid amounts and ids are dropped without throwing", () => {
    expect(cleanTargets(3000000, { makan001: 1000000, bad: 5, makan002: -1, makan003: 1.5, makan004: 10_000_000_000 })).toEqual({ target: 3000000, catTargets: { makan001: 1000000 } });
    expect(cleanTargets("x", null)).toEqual({ target: 0, catTargets: {} });
    expect(cleanTargets(0, [])).toEqual({ target: 0, catTargets: {} });
  });
  it("Alerts: malformed keys dropped and keys older than 13 months pruned", () => {
    const a = cleanAlerts({ "2026-12:all:80": true, "2024-01:all:80": true, junk: true, "2026-12:all:90": true, "2026-12:all:proj": true }, "2026-12-12");
    expect(Object.keys(a).sort()).toEqual(["2026-12:all:80", "2026-12:all:proj"]);
  });
  it("Vault round trip keeps targets, alerts, and unknown fields", () => {
    const v = { ...defaultVault(), target: 3000000, catTargets: { makan001: 500000 }, alerts: { "2026-12:all:80": true }, future: 1 };
    const back = parseVault(JSON.parse(JSON.stringify(v)))!;
    expect(back.target).toBe(3000000);
    expect(back.catTargets).toEqual({ makan001: 500000 });
    expect(back.alerts).toEqual({ "2026-12:all:80": true });
    expect(back.future).toBe(1);
  });
  it("Older vaults without these fields get safe defaults", () => {
    const back = parseVault({ v: 1, name: "", categories: [] })!;
    expect([back.target, back.catTargets, back.alerts]).toEqual([0, {}, {}]);
  });
});
