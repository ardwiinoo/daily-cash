import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadPaid, markPaid, saveSub, setSkip, undoPaid } from "@/lib/client/charges";
import { memoryQueueStore } from "@/lib/client/queue-store";
import { enqueueOp, replay } from "@/lib/client/sync";
import { ensureVault, mutateVault, readVault } from "@/lib/client/vault";
import { chargesIn, groupsFor, subEntryId, type Subscription } from "@/lib/domain/subscriptions";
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
const NETFLIX: Subscription = { id: "netflix1", name: "Netflix Uji", amt: 186000, cycle: "monthly", day: 5, start: "2026-12-01", cat: "cat00001" };
const rows = async (userId: string) => Number((await admin.query("select count(*) as n from entries where user_id = $1", [userId])).rows[0].n);

async function setup() {
  const a = await newAccount(server, admin);
  const v = await ensureVault(a.first.client);
  if (!v.ok) throw new Error("vault");
  // Subscription ids are random per account in the app; tests mimic that so accounts never share an entry id.
  const n: Subscription = { ...NETFLIX, id: Math.random().toString(36).slice(2, 10).padEnd(8, "0") };
  const ch = chargesIn([n], "2026-12")[0];
  return { a, cats: v.state.content.categories, n, ch };
}

describe("Marking a charge paid creates a real expense record (client layer)", () => {
  it("Mark paid with default values: one record with the deterministic id, and the charge becomes paid", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    const save = (op: Parameters<typeof enqueueOp>[1]) => enqueueOp(store, op);
    const id = await markPaid(a.first.client, save, cats, ch, 186000, TODAY, NOW);
    expect(id).toBe(subEntryId(n.id, "2026-12"));
    await replay(a.first.client, store);
    expect(await rows(a.account.userId)).toBe(1);
    const paid = await loadPaid(a.first.client, [], TODAY);
    if (!paid.ok) throw new Error("load");
    expect(paid.paid.get(id)).toBe(186000);
    expect(groupsFor([n], paid.paid, {}, "2026-12", TODAY).paid.count).toBe(1);
  });

  it("Amount differs from the subscription: the record keeps the confirmed amount, the subscription is unchanged", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    await markPaid(a.first.client, (op) => enqueueOp(store, op), cats, ch, 195000, TODAY, NOW);
    await replay(a.first.client, store);
    const paid = await loadPaid(a.first.client, [], TODAY);
    if (!paid.ok) throw new Error("load");
    expect([...paid.paid.values()]).toEqual([195000]);
    expect(n.amt).toBe(186000);
  });

  it("Two devices mark at the same time: exactly one record", async () => {
    const { a, cats, ch } = await setup();
    const b = a.second();
    const sa = memoryQueueStore();
    const sb = memoryQueueStore();
    await markPaid(a.first.client, (op) => enqueueOp(sa, op), cats, ch, 186000, TODAY, NOW);
    await markPaid(b.client, (op) => enqueueOp(sb, op), cats, ch, 190000, "2026-12-13", NOW);
    await Promise.all([replay(a.first.client, sa), replay(b.client, sb)]);
    expect(await rows(a.account.userId)).toBe(1);
  });

  it("Marked while offline: the charge shows as paid at once and is sent once when back online", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    a.first.offline.on = true;
    await markPaid(a.first.client, (op) => enqueueOp(store, op), cats, ch, 186000, TODAY, NOW);
    const offline = await loadPaid(a.first.client, await store.all(), TODAY);
    if (!offline.ok) throw new Error("load");
    expect(offline.offline).toBe(true);
    expect(offline.paid.has(subEntryId(n.id, "2026-12"))).toBe(true);
    a.first.offline.on = false;
    await replay(a.first.client, store);
    await replay(a.first.client, store);
    expect(await rows(a.account.userId)).toBe(1);
  });

  it("A mark made on another account's id is refused (no cross-account overwrite)", async () => {
    const { a, cats, n, ch } = await setup();
    const other = await setup();
    const stolen = chargesIn([{ ...other.n, id: n.id }], "2026-12")[0]; // same subscription id on another account
    const sa = memoryQueueStore();
    const so = memoryQueueStore();
    await markPaid(a.first.client, (op) => enqueueOp(sa, op), cats, ch, 186000, TODAY, NOW);
    await replay(a.first.client, sa);
    await markPaid(other.a.first.client, (op) => enqueueOp(so, op), other.cats, stolen, 1, TODAY, NOW);
    const r = await replay(other.a.first.client, so);
    expect(r.dropped).toHaveLength(1);
    expect(await rows(a.account.userId)).toBe(1);
  });
});

describe("Skip and undo (client layer)", () => {
  it("Undo paid deletes the record and the charge returns to pending or overdue", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    const save = (op: Parameters<typeof enqueueOp>[1]) => enqueueOp(store, op);
    await markPaid(a.first.client, save, cats, ch, 186000, TODAY, NOW);
    await replay(a.first.client, store);
    await undoPaid(save, ch, 2);
    await replay(a.first.client, store);
    expect(await rows(a.account.userId)).toBe(0);
    const paid = await loadPaid(a.first.client, [], TODAY);
    if (!paid.ok) throw new Error("load");
    expect(groupsFor([n], paid.paid, {}, "2026-12", TODAY).overdue.count).toBe(1);
  });

  it("Delete from History has the same effect (the entry is just deleted)", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    await markPaid(a.first.client, (op) => enqueueOp(store, op), cats, ch, 186000, TODAY, NOW);
    await replay(a.first.client, store);
    await enqueueOp(store, { id: subEntryId(n.id, "2026-12"), kind: "delete", ts: 3 });
    await replay(a.first.client, store);
    const paid = await loadPaid(a.first.client, [], TODAY);
    if (!paid.ok) throw new Error("load");
    expect(paid.paid.size).toBe(0);
  });

  it("Mark, undo, mark collapses to one operation per entry", async () => {
    const { a, cats, ch } = await setup();
    const store = memoryQueueStore();
    a.first.offline.on = true;
    const save = (op: Parameters<typeof enqueueOp>[1]) => enqueueOp(store, op);
    await markPaid(a.first.client, save, cats, ch, 186000, TODAY, NOW);
    await undoPaid(save, ch, 2);
    await markPaid(a.first.client, save, cats, ch, 186000, TODAY, { ts: NOW.ts, ms: 3 });
    const ops = await store.all();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("put");
  });

  it("Skip writes a key to the vault; undo removes it; the vault survives a concurrent edit", async () => {
    const { a, n, ch } = await setup();
    const b = a.second();
    const change = (c: typeof a.first.client) => (fn: Parameters<typeof mutateVault>[1]) => mutateVault(c, fn);
    await saveSub(change(a.first.client), n, true);
    await Promise.all([setSkip(change(a.first.client), ch, true, TODAY), mutateVault(b.client, (v) => ({ ok: true, value: { ...v, name: "Dewi" } }))]);
    const r = await readVault(a.first.client);
    if (!r.ok) throw new Error("vault");
    expect(r.state.content.skips).toEqual({ [`${n.id}:2026-12`]: true });
    expect(r.state.content.name).toBe("Dewi");
    expect(r.state.content.subs).toHaveLength(1);
    await setSkip(change(a.first.client), ch, false, TODAY);
    const r2 = await readVault(a.first.client);
    if (!r2.ok) throw new Error("vault");
    expect(r2.state.content.skips).toEqual({});
  });

  it("Adding an existing id is refused", async () => {
    const { a, n } = await setup();
    const change = (fn: Parameters<typeof mutateVault>[1]) => mutateVault(a.first.client, fn);
    expect((await saveSub(change, n, true)).ok).toBe(true);
    expect(await saveSub(change, n, true)).toMatchObject({ ok: false, reason: "refused" });
  });
});

describe("No readable text in the database", () => {
  it("After add subscription and mark paid, 'Netflix Uji' and its amount are nowhere in the tables", async () => {
    const { a, cats, n, ch } = await setup();
    const store = memoryQueueStore();
    await saveSub((fn) => mutateVault(a.first.client, fn), n, true);
    await markPaid(a.first.client, (op) => enqueueOp(store, op), cats, ch, 186000, TODAY, NOW);
    await replay(a.first.client, store);
    const hits: string[] = [];
    for (const t of ["users", "sessions", "vault", "entries"]) {
      for (const row of (await admin.query(`select * from ${t}`)).rows) {
        for (const [col, val] of Object.entries(row)) {
          const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
          if (bytes.includes(Buffer.from("Netflix Uji"))) hits.push(`${t}.${col}`);
          if (Buffer.isBuffer(val) && bytes.includes(Buffer.from("186000"))) hits.push(`${t}.${col}:amt`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
