import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { markPaid } from "@/lib/client/charges";
import { newEntryId, sealEntry } from "@/lib/client/entries";
import { memoryQueueStore } from "@/lib/client/queue-store";
import { checkAfterSaving, loadEverything, loadRange, paidFrom, recordAlerts, saveTargets, sixMonthRange } from "@/lib/client/summary-data";
import { enqueueOp, replay } from "@/lib/client/sync";
import { ensureVault, mutateVault, readVault } from "@/lib/client/vault";
import { figures } from "@/lib/domain/budget";
import { balance, monthTotals } from "@/lib/domain/summary";
import { chargesIn, type Subscription } from "@/lib/domain/subscriptions";
import { adminClient } from "./helpers";
import { makeCtx, type Ctx } from "./api-helpers";
import { newAccount } from "./client-helpers";

let admin: Client;
let server: Ctx;
beforeAll(async () => {
  admin = await adminClient();
  server = makeCtx();
});
afterAll(async () => {
  await server.end();
  await admin.end();
});

const TODAY = "2026-12-12";
const NOW = { ts: "2026-12-12T05:00:00.000Z", ms: 1 };

async function setup() {
  const a = await newAccount(server, admin);
  const v = await ensureVault(a.first.client);
  if (!v.ok) throw new Error("vault");
  const store = memoryQueueStore();
  const save = (op: Parameters<typeof enqueueOp>[1]) => enqueueOp(store, op);
  const cats = v.state.content.categories;
  const makan = cats.find((c) => c.name === "Makan")!.id;
  const put = async (date: string, amt: number, type: "in" | "out" = "out", cat = makan) =>
    save(await sealEntry(a.first.client, newEntryId(), date, { amt, type, cat, note: "uji", ts: `${date}T05:00:00.000Z` }, true, Date.now()));
  return { a, v, store, save, cats, makan, put, change: (fn: Parameters<typeof mutateVault>[1]) => mutateVault(a.first.client, fn) };
}

describe("Summary counts real records only (client layer)", () => {
  it("Figures match what was saved; a pending subscription changes nothing; marking it paid counts by record date", async () => {
    const s = await setup();
    await s.put("2026-12-02", 400000);
    await s.put("2026-12-08", 200000);
    await s.put("2026-11-20", 1000000, "in");
    await replay(s.a.first.client, s.store);
    const sub: Subscription = { id: "netflix1", name: "Netflix Uji", amt: 186000, cycle: "monthly", day: 3, start: "2026-12-01", cat: s.makan };
    const pendingOne: Subscription = { id: "pending1", name: "Pending", amt: 99000, cycle: "monthly", day: 20, start: "2026-12-01", cat: s.makan };

    const r1 = await loadRange(s.a.first.client, [], "2026-12-01", "2026-12-31");
    if (!r1.ok) throw new Error("load");
    expect(monthTotals(r1.entries, "2026-12").expense).toBe(600000);
    const before = figures({ entries: r1.entries, subs: [sub, pendingOne], skips: {}, paid: paidFrom(r1.entries), target: 3000000, month: "2026-12", today: TODAY });
    expect([before.used, before.M]).toEqual([600000, 99000 + 186000]); // Netflix (day 3) is overdue, so it is reserved but not spent

    await markPaid(s.a.first.client, s.save, s.cats, chargesIn([sub], "2026-12")[0], 186000, TODAY, NOW);
    await replay(s.a.first.client, s.store);
    const r2 = await loadRange(s.a.first.client, [], "2026-12-01", "2026-12-31");
    if (!r2.ok) throw new Error("load");
    const after = figures({ entries: r2.entries, subs: [sub, pendingOne], skips: {}, paid: paidFrom(r2.entries), target: 3000000, month: "2026-12", today: TODAY });
    expect([after.V, after.S, after.used, after.M]).toEqual([600000, 186000, 786000, 99000]);
    expect(after.allowance).toBe(Math.floor((3000000 - 786000 - 99000) / 20));

    const all = await loadEverything(s.a.first.client, []);
    if (!all.ok) throw new Error("load");
    expect(balance(all.entries)).toBe(1000000 - 786000);
  });

  it("Offline: the range load falls back to the queue and says so", async () => {
    const s = await setup();
    await s.put("2026-12-02", 1234);
    s.a.first.offline.on = true;
    const r = await loadRange(s.a.first.client, await s.store.all(), "2026-12-01", "2026-12-31");
    if (!r.ok) throw new Error("load");
    expect(r.offline).toBe(true);
    expect(monthTotals(r.entries, "2026-12").expense).toBe(1234);
  });

  it("No summary data on the wire: only date-range listings, no month label, amount or category in any body", async () => {
    const s = await setup();
    await s.put("2026-12-02", 4242);
    await replay(s.a.first.client, s.store);
    s.a.first.sent.length = 0;
    const { from, to } = sixMonthRange("2026-12");
    await loadRange(s.a.first.client, [], from, to);
    await loadEverything(s.a.first.client, []);
    expect(s.a.first.sent.every((x) => x.method === "GET" && x.path.startsWith("/api/entries?") && x.body === undefined)).toBe(true);
    expect(JSON.stringify(s.a.first.sent)).not.toContain(s.makan);
    expect(from).toBe("2026-07-01");
    expect(to).toBe("2026-12-31");
  });
});

describe("Targets live in the vault (client layer)", () => {
  it("Set a monthly target and a category target, then remove them", async () => {
    const s = await setup();
    expect((await saveTargets(s.change, { target: 3000000, catTargets: { [s.makan]: 1000000 } })).ok).toBe(true);
    let r = await readVault(s.a.first.client);
    if (!r.ok) throw new Error("vault");
    expect([r.state.content.target, r.state.content.catTargets]).toEqual([3000000, { [s.makan]: 1000000 }]);
    await saveTargets(s.change, { target: 0, catTargets: { [s.makan]: 0 } });
    r = await readVault(s.a.first.client);
    if (!r.ok) throw new Error("vault");
    expect([r.state.content.target, r.state.content.catTargets]).toEqual([0, {}]);
  });

  it("Two devices change different targets at the same time: both survive", async () => {
    const s = await setup();
    const b = s.a.second();
    const other = (fn: Parameters<typeof mutateVault>[1]) => mutateVault(b.client, fn);
    await Promise.all([
      s.change((v) => ({ ok: true, value: { ...v, target: 2500000 } })),
      other((v) => ({ ok: true, value: { ...v, catTargets: { ...v.catTargets, [s.makan]: 700000 } } })),
    ]);
    const r = await readVault(s.a.first.client);
    if (!r.ok) throw new Error("vault");
    expect([r.state.content.target, r.state.content.catTargets]).toEqual([2500000, { [s.makan]: 700000 }]);
  });

  it("Offline: saving a target needs the connection", async () => {
    const s = await setup();
    s.a.first.offline.on = true;
    expect(await saveTargets(s.change, { target: 1000, catTargets: {} })).toMatchObject({ ok: false, reason: "network" });
  });

  it("Alerts are recorded in the vault and old months are pruned", async () => {
    const s = await setup();
    await recordAlerts(s.change, ["2024-01:all:80"], "2024-01-10");
    await recordAlerts(s.change, ["2026-12:all:80"], TODAY);
    const r = await readVault(s.a.first.client);
    if (!r.ok) throw new Error("vault");
    expect(r.state.content.alerts).toEqual({ "2026-12:all:80": true });
  });
});

describe("Warnings after a save (client layer)", () => {
  it("Crossing 80 percent gives the message once; recorded alerts silence it", async () => {
    const s = await setup();
    await saveTargets(s.change, { target: 1000000, catTargets: {} });
    await s.put("2026-12-02", 850000);
    await replay(s.a.first.client, s.store);
    const vault = (await readVault(s.a.first.client)) as Extract<Awaited<ReturnType<typeof readVault>>, { ok: true }>;
    const first = await checkAfterSaving(s.a.first.client, [], vault.state.content, TODAY);
    expect(first?.message).toBe("Sudah sekitar 80% dari targetmu bulan ini.");
    expect(first?.record).toEqual(["2026-12:all:80"]);
    await recordAlerts(s.change, first!.record, TODAY);
    const vault2 = (await readVault(s.a.first.client)) as typeof vault;
    // With the 80% level silenced, the projection (about 2.19 million against 1 million) gets its single note.
    const second = await checkAfterSaving(s.a.first.client, [], vault2.state.content, TODAY);
    expect(second?.message).toContain("Cek pelan-pelan ya.");
    expect(second?.record).toEqual(["2026-12:all:proj"]);
    await recordAlerts(s.change, second!.record, TODAY);
    const vault3 = (await readVault(s.a.first.client)) as typeof vault;
    expect((await checkAfterSaving(s.a.first.client, [], vault3.state.content, TODAY))?.message).toBeNull();
  });

  it("Offline: no check (the used amount would be incomplete)", async () => {
    const s = await setup();
    await saveTargets(s.change, { target: 1000, catTargets: {} });
    const vault = (await readVault(s.a.first.client)) as Extract<Awaited<ReturnType<typeof readVault>>, { ok: true }>;
    s.a.first.offline.on = true;
    expect(await checkAfterSaving(s.a.first.client, [], vault.state.content, TODAY)).toBeNull();
  });
});

describe("Target data is encrypted", () => {
  it("No readable target, amount, or alert key appears in any table", async () => {
    const s = await setup();
    await saveTargets(s.change, { target: 3141592, catTargets: {} });
    await recordAlerts(s.change, ["2026-12:all:80"], TODAY);
    await s.put("2026-12-02", 2718281);
    await replay(s.a.first.client, s.store);
    const hits: string[] = [];
    // Only this account's rows: among the tens of thousands of random ids of other tests, seven digits can turn up by chance.
    for (const [t, owner] of [["users", "id"], ["sessions", "user_id"], ["vault", "user_id"], ["entries", "user_id"]]) {
      const { rows } = await admin.query(`select * from ${t} where ${owner} = $1`, [s.a.first.client.userId]);
      expect(rows.length, t).toBeGreaterThan(0);
      for (const row of rows) {
        for (const [col, val] of Object.entries(row)) {
          const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
          for (const needle of ["3141592", "2718281", "2026-12:all:80", "catTargets"]) if (bytes.includes(Buffer.from(needle))) hits.push(`${t}.${col}:${needle}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
