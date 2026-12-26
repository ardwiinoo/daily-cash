// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildCsv } from "@/lib/domain/csv";
import { defaultCategories } from "@/lib/domain/categories";
import { badgeCount, chargeDate, chargesIn, cleanSkips, cleanSubs, dropSub, forecast, groupsFor, hasEnded, MAX_SUBS, putBackSub, sAndM, statusOf, subEntryId, validateSub, validationText, type Subscription } from "@/lib/domain/subscriptions";
import { parseVault } from "@/lib/domain/vault-model";

const sub = (over: Partial<Subscription> & { id: string; name: string; amt: number }): Subscription => ({ cycle: "monthly", day: 5, start: "2026-01-01", cat: "cat00001", ...over });
const netflix = sub({ id: "netflix1", name: "Netflix", amt: 186000, day: 5 });
const noPaid = new Map<string, number>();
const noSkips = {};

describe("Subscriptions do not deduct from the balance automatically", () => {
  it("Due date passes without a mark: the charge is overdue and no record exists", () => {
    const c = chargesIn([netflix], "2026-12")[0];
    expect(statusOf(c, noPaid, noSkips, "2026-12-12")).toBe("overdue");
    expect(noPaid.size).toBe(0); // nothing was created: status is only derived
  });
  it("New subscription whose start date is today: no December charge", () => {
    expect(chargeDate(sub({ id: "aaaaaaaa", name: "X", amt: 1, day: 5, start: "2026-12-12" }), "2026-12")).toBeNull();
  });
  it("New subscription whose start date is early in the month: December charge is overdue", () => {
    const s = sub({ id: "aaaaaaaa", name: "X", amt: 1, day: 5, start: "2026-12-01" });
    expect(statusOf(chargesIn([s], "2026-12")[0], noPaid, noSkips, "2026-12-12")).toBe("overdue");
  });
});

describe("Charge status is derived from real data", () => {
  const c = chargesIn([sub({ id: "netflix1", name: "N", amt: 100, day: 20 })], "2026-12")[0];
  it("Pending status", () => expect(statusOf(c, noPaid, noSkips, "2026-12-12")).toBe("pending"));
  it("Due today is still pending", () => expect(statusOf(c, noPaid, noSkips, "2026-12-20")).toBe("pending"));
  it("Paid wins over skipped", () => {
    const paid = new Map([[subEntryId("netflix1", "2026-12"), 100]]);
    expect(statusOf(c, paid, { "netflix1:2026-12": true }, "2026-12-12")).toBe("paid");
  });
  it("Skipped", () => expect(statusOf(c, noPaid, { "netflix1:2026-12": true }, "2026-12-30")).toBe("skipped"));
  it("60-day overdue window: an old unmarked charge is not shown and not counted", () => {
    const old = chargesIn([sub({ id: "oldsub01", name: "Lama", amt: 5000, day: 5 })], "2026-09")[0];
    expect(statusOf(old, noPaid, noSkips, "2026-12-12")).toBeNull();
    const g = groupsFor([sub({ id: "oldsub01", name: "Lama", amt: 5000, day: 5, start: "2026-09-01", until: "2026-09-30" })], noPaid, noSkips, "2026-12", "2026-12-12");
    expect(g.overdue.count + g.pending.count + g.paid.count + g.skipped.count).toBe(0);
    expect(badgeCount([sub({ id: "oldsub01", name: "Lama", amt: 5000, day: 5, start: "2026-09-01", until: "2026-09-30" })], noPaid, noSkips, "2026-12-12")).toBe(0);
  });
  it("Exactly 60 days back is still inside the window", () => {
    const s = sub({ id: "edge0001", name: "E", amt: 1, day: 13, start: "2026-10-01" });
    expect(statusOf(chargesIn([s], "2026-10")[0], noPaid, noSkips, "2026-12-12")).toBe("overdue"); // 2026-10-13 is 60 days before 12-12
    expect(statusOf(chargesIn([s], "2026-10")[0], noPaid, noSkips, "2026-12-13")).toBeNull();
  });
});

describe("Subscription record identifiers are deterministic", () => {
  it("Deterministic: same input twice, valid version-8 RFC 4122 UUID", () => {
    const a = subEntryId("sub-netflix", "2026-12");
    expect(subEntryId("sub-netflix", "2026-12")).toBe(a);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("Different period gives a different id", () => {
    expect(subEntryId("sub-netflix", "2026-12")).not.toBe(subEntryId("sub-netflix", "2027-01"));
  });
  it("Matches an independent SHA-256 computation (test vector)", () => {
    const d = createHash("sha256").update("kas/sub/v1|sub-netflix|2026-12").digest().subarray(0, 16);
    d[6] = (d[6] & 0x0f) | 0x80;
    d[8] = (d[8] & 0x3f) | 0x80;
    const h = d.toString("hex");
    expect(subEntryId("sub-netflix", "2026-12")).toBe(`${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`);
  });
});

describe("Charge dates and cycles", () => {
  it("End-of-month clamping: day 31 in February 2027 is the 28th", () => {
    expect(chargeDate(sub({ id: "aaaaaaaa", name: "X", amt: 1, day: 31 }), "2027-02")).toBe("2027-02-28");
    expect(chargeDate(sub({ id: "aaaaaaaa", name: "X", amt: 1, day: 31 }), "2026-04")).toBe("2026-04-30");
  });
  it("Leap year: yearly 29 February", () => {
    const y = sub({ id: "aaaaaaaa", name: "X", amt: 1, cycle: "yearly", day: 29, month: 2 });
    expect(chargeDate(y, "2028-02")).toBe("2028-02-29");
    expect(chargeDate(y, "2027-02")).toBe("2027-02-28");
  });
  it("Yearly subscription in another month has no charge", () => {
    expect(chargeDate(sub({ id: "aaaaaaaa", name: "X", amt: 1, cycle: "yearly", day: 10, month: 3 }), "2026-12")).toBeNull();
  });
  it("Ended subscription: no charges after until", () => {
    const s = sub({ id: "aaaaaaaa", name: "X", amt: 1, day: 5, until: "2026-10-15" });
    expect(chargeDate(s, "2026-10")).toBe("2026-10-05");
    expect(chargeDate(s, "2026-11")).toBeNull();
  });
});

describe("Current-month charge list", () => {
  it("Group summary: paid, skipped, pending totals; pending is not spending", () => {
    const st = "2026-12-01";
    const a = sub({ id: "aaaaaaa1", name: "Netflix", amt: 186000, day: 3, start: st });
    const b = sub({ id: "bbbbbbb1", name: "Spotify", amt: 55000, day: 4, start: st });
    const c = sub({ id: "ccccccc1", name: "C", amt: 59000, day: 20, start: st });
    const d = sub({ id: "ddddddd1", name: "D", amt: 40000, day: 25, start: st });
    const paid = new Map([[subEntryId("aaaaaaa1", "2026-12"), 186000]]);
    const g = groupsFor([a, b, c, d], paid, { "bbbbbbb1:2026-12": true }, "2026-12", "2026-12-12");
    expect([g.paid.total, g.skipped.total, g.pending.total]).toEqual([186000, 55000, 99000]);
    expect([g.paid.count, g.skipped.count, g.pending.count, g.overdue.count]).toEqual([1, 1, 2, 0]);
  });
  it("A paid charge shows the recorded amount", () => {
    const paid = new Map([[subEntryId("netflix1", "2026-12"), 195000]]);
    expect(groupsFor([netflix], paid, noSkips, "2026-12", "2026-12-12").paid.total).toBe(195000);
  });
  it("Paid in the following month: the December charge is paid, not overdue, in January", () => {
    const paid = new Map([[subEntryId("netflix1", "2026-12"), 186000]]);
    const g = groupsFor([netflix], paid, noSkips, "2027-01", "2027-01-12");
    expect(g.overdue.rows.map((r) => r.period)).toEqual(["2027-01"]); // only January itself; December is paid
  });
  it("An unpaid December charge still shows as overdue in early January", () => {
    const g = groupsFor([netflix], noPaid, noSkips, "2027-01", "2027-01-02");
    expect(g.overdue.rows.map((r) => r.period)).toEqual(["2026-11", "2026-12"]); // both still inside 60 days
    expect(g.pending.rows.map((r) => r.period)).toEqual(["2027-01"]);
  });
});

describe("12-month forecast", () => {
  it("Yearly only in its month", () => {
    const m = sub({ id: "monthly1", name: "M", amt: 100000, day: 1, start: "2026-01-01" });
    const y = sub({ id: "yearly01", name: "Y", amt: 1200000, cycle: "yearly", day: 15, month: 3, start: "2026-01-01" });
    const f = forecast([m, y], noSkips, "2026-12");
    expect(f).toHaveLength(12);
    expect(f.find((x) => x.period === "2027-03")!.total).toBe(1300000);
    expect(f.filter((x) => x.period !== "2027-03").every((x) => x.total === 100000)).toBe(true);
    expect(f[0].period).toBe("2026-12");
    expect(f[11].period).toBe("2027-11");
  });
  it("Skipped charges are excluded", () => {
    const f = forecast([netflix], { "netflix1:2026-12": true }, "2026-12", 2);
    expect(f.map((x) => x.total)).toEqual([0, 186000]);
  });
});

describe("Figures for the budget target", () => {
  it("S and M", () => {
    const st = "2026-12-01";
    const a = sub({ id: "aaaaaaa1", name: "A", amt: 186000, day: 3, start: st });
    const c = sub({ id: "ccccccc1", name: "C", amt: 59000, day: 20, start: st });
    const d = sub({ id: "ddddddd1", name: "D", amt: 40000, day: 25, start: st });
    const b = sub({ id: "bbbbbbb1", name: "B", amt: 55000, day: 4, start: st });
    const paid = new Map([[subEntryId("aaaaaaa1", "2026-12"), 186000]]);
    expect(sAndM([a, b, c, d], paid, { "bbbbbbb1:2026-12": true }, "2026-12", "2026-12-12")).toEqual({ S: 186000, M: 99000 });
  });
});

describe("Subscriptions tab badge", () => {
  it("Badge: one overdue and one pending due tomorrow gives 2", () => {
    const over = sub({ id: "over0001", name: "O", amt: 1, day: 5, start: "2026-12-01" });
    const soon = sub({ id: "soon0001", name: "S", amt: 1, day: 13, start: "2026-12-01" });
    expect(badgeCount([over, soon], noPaid, noSkips, "2026-12-12")).toBe(2);
  });
  it("Counts a charge due in a few days across the month boundary", () => {
    const next = sub({ id: "next0001", name: "N", amt: 1, day: 1, start: "2027-01-01" });
    expect(badgeCount([next], noPaid, noSkips, "2026-12-30")).toBe(1);
  });
  it("All clear: nothing overdue and nothing within 3 days", () => {
    const far = sub({ id: "far00001", name: "F", amt: 1, day: 25, start: "2026-12-01" });
    expect(badgeCount([far], noPaid, noSkips, "2026-12-12")).toBe(0);
  });
});

describe("Subscriptions are encrypted and bounded", () => {
  const ok = { id: "abcd1234", name: "Netflix", amt: 186000, cycle: "monthly", day: 5, start: "2026-01-01", cat: "cat00001" };
  it("Count limit: the 61st subscription is rejected with a reason", () => {
    expect(validateSub(ok, MAX_SUBS - 1, true).ok).toBe(true);
    expect(validateSub(ok, MAX_SUBS, true)).toEqual({ ok: false, reason: "limit" });
    expect(validateSub(ok, MAX_SUBS, false).ok).toBe(true); // editing is not adding
  });
  it("Name limit is 30 characters", () => {
    expect(validateSub({ ...ok, name: "x".repeat(30) }, 0, true).ok).toBe(true);
    expect(validateSub({ ...ok, name: "x".repeat(31) }, 0, true)).toEqual({ ok: false, reason: "name" });
  });
  it("Corrupt data: the invalid subscription is dropped and the valid one remains, without throwing", () => {
    const list = cleanSubs([{ ...ok, id: "bad00001", amt: -5 }, ok, 7, null, { ...ok, id: "bad00002", cycle: "yearly" }, { ...ok, id: "bad00003", day: 32 }, { ...ok, id: "bad00004", amt: 1.5 }]);
    expect(list.map((s) => s.id)).toEqual(["abcd1234"]);
    const vault = parseVault({ v: 1, name: "", categories: [], subs: [{ ...ok, amt: -1 }, ok], skips: { "abcd1234:2026-12": true, junk: true } });
    expect(vault!.subs).toHaveLength(1);
    expect(vault!.skips).toEqual({ "abcd1234:2026-12": true });
  });
  it("Skip keys older than 13 months are dropped", () => {
    const k = cleanSkips({ "abcd1234:2025-10": true, "abcd1234:2025-11": true, "abcd1234:2026-12": true }, "2026-12-12");
    expect(Object.keys(k)).toEqual(["abcd1234:2025-11", "abcd1234:2026-12"]);
  });
  it("Yearly needs a month, the end date cannot precede the start", () => {
    expect(validateSub({ ...ok, cycle: "yearly" }, 0, true)).toEqual({ ok: false, reason: "month" });
    expect(validateSub({ ...ok, until: "2025-12-31" }, 0, true)).toEqual({ ok: false, reason: "until" });
  });
});

describe("CSV export includes mark-paid records as ordinary records", () => {
  it("A subscription record is a normal expense row with the subscription name as its note", () => {
    const cats = defaultCategories(() => `c${Math.random().toString(36).slice(2, 9)}`);
    const tagihan = cats.find((c) => c.name === "Tagihan")!;
    const { text } = buildCsv([{ id: subEntryId("netflix1", "2026-12"), occurredOn: "2026-12-12", content: { amt: 186000, type: "out", cat: tagihan.id, note: "Netflix", ts: "2026-12-12T05:00:00.000Z", sub: { id: "netflix1", period: "2026-12" } } }], cats);
    expect(text).toContain("2026-12-12,keluar,Tagihan,186000,Netflix");
  });
});

describe("Subscriptions can be deleted", () => {
  const others = Array.from({ length: MAX_SUBS - 1 }, (_, i) => sub({ id: `sub${String(i).padStart(5, "0")}`, name: `S${i}`, amt: 100 }));
  const skips = { "netflix1:2026-11": true, "sub00000:2026-11": true } as const;
  const full = [others[0], netflix, ...others.slice(1)];

  it("Room for a new one; the message at the limit says to delete", () => {
    const d = dropSub({ subs: full, skips }, "netflix1");
    expect(validateSub({ ...netflix, id: "baru0001" }, full.length, true)).toEqual({ ok: false, reason: "limit" });
    expect(validateSub({ ...netflix, id: "baru0001" }, d.subs.length, true).ok).toBe(true);
    expect(validationText("limit")).toContain("Hapus yang sudah tidak dipakai");
    expect(d.skips).toEqual({ "sub00000:2026-11": true });
    expect(chargesIn(d.subs, "2026-12").some((c) => c.sub.id === "netflix1")).toBe(false);
  });
  it("Undo: same data and place, paid months are paid again, skipped ones skipped", () => {
    const d = dropSub({ subs: full, skips }, "netflix1");
    const back = putBackSub(d, d.removed!)!;
    expect(back).toEqual({ subs: full, skips });
    const paid = new Map([[subEntryId("netflix1", "2026-12"), 186000]]);
    expect(groupsFor(back.subs, paid, back.skips, "2026-12", "2026-12-12").paid.total).toBe(186000);
  });
  it("Undo keeps what another device changed, does nothing twice, and never goes over the limit", () => {
    const d = dropSub({ subs: [netflix, others[0]], skips: {} }, "netflix1");
    const later = { subs: [{ ...others[0], amt: 999 }, others[1]], skips: { "sub00001:2026-12": true as const } };
    const back = putBackSub(later, d.removed!)!;
    expect(back.subs.map((s) => [s.id, s.amt])).toEqual([["netflix1", 186000], ["sub00000", 999], ["sub00001", 100]]);
    expect(back.skips).toEqual(later.skips);
    expect(putBackSub(back, d.removed!)).toEqual(back);
    expect(putBackSub({ subs: [...others, sub({ id: "baru0001", name: "B", amt: 1 })], skips: {} }, d.removed!)).toBeNull();
    expect(dropSub(later, "tidakada").removed).toBeNull();
  });
});

describe("Ended subscriptions are out of the way", () => {
  it("One ended: yesterday counts as ended, today does not", () => {
    expect(["2026-12-11", "2026-12-12", undefined].map((until) => hasEnded({ ...netflix, until }, "2026-12-12"))).toEqual([true, false, false]);
  });
});
