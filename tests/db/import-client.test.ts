import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAll } from "@/lib/client/entries";
import { commitImport, prepareImport, waitSent } from "@/lib/client/import";
import { memoryQueueStore } from "@/lib/client/queue-store";
import { enqueueOp, replay } from "@/lib/client/sync";
import { ensureVault, mutateVault, readVault } from "@/lib/client/vault";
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

const NOW = "2026-12-12T05:00:00.000Z";
const FILE = [
  "tanggal,jenis,kategori,jumlah,catatan,waktu,sumber,langganan,periode,id",
  "2026-12-01,masuk,Gaji,3141592,,2026-12-01T01:05:12Z,manual,,,id-gaji",
  "2026-12-20,keluar,Makan,2718281,sate-uji,2026-12-20T05:41:03Z,manual,,,id-sate",
  "2026-12-05,keluar,Hiburan,54000,,2026-12-05T02:10:44Z,langganan,Netflix,2026-12,id-nflx",
  "2026-12-06,keluar,Kopi Uji,12000,pagi,,manual,,,id-kopi",
  "",
].join("\r\n");

async function setup() {
  const a = await newAccount(server, admin);
  const v = await ensureVault(a.first.client);
  if (!v.ok) throw new Error("vault");
  const store = memoryQueueStore();
  const save = (op: Parameters<typeof enqueueOp>[1]) => enqueueOp(store, op);
  const change = (fn: Parameters<typeof mutateVault>[1]) => mutateVault(a.first.client, fn);
  const cats = async () => {
    const r = await readVault(a.first.client);
    if (!r.ok) throw new Error("vault");
    return r.state.content.categories;
  };
  const run = async (text: string, on = a.first) => {
    const prep = await prepareImport(on.client, await store.all(), await cats(), text, NOW);
    if (!prep.ok) throw new Error(prep.reason);
    const done = await commitImport(on.client, change, save, prep.plan, 1);
    if (!done.ok) throw new Error(done.reason);
    await replay(on.client, store);
    return prep.plan;
  };
  const all = async (on = a.first) => {
    const r = await loadAll(on.client, []);
    if (!r.ok) throw new Error("load");
    return r.entries;
  };
  return { a, store, save, change, cats, run, all };
}

describe("Imported rows are real records (client layer)", () => {
  it("Rows appear in the loaded entries, new categories exist once, v2 subscription row is an ordinary expense", async () => {
    const s = await setup();
    const plan = await s.run(FILE);
    expect([plan.ready.length, plan.newCategories.map((c) => c.name)]).toEqual([4, ["Kopi Uji"]]);
    const entries = await s.all();
    expect(entries).toHaveLength(4);
    expect(entries.every((e) => e.content && !e.content.sub)).toBe(true);
    expect(entries.reduce((n, e) => n + (e.content!.type === "out" ? e.content!.amt : 0), 0)).toBe(2718281 + 54000 + 12000);
    const kopi = (await s.cats()).filter((c) => c.name === "Kopi Uji");
    expect(kopi).toHaveLength(1);
    expect(entries.find((e) => e.content!.note === "pagi")!.content!.cat).toBe(kopi[0].id);
  });
  it("Cancel: preparing saves nothing", async () => {
    const s = await setup();
    const prep = await prepareImport(s.a.first.client, [], await s.cats(), FILE, NOW);
    expect(prep.ok).toBe(true);
    expect(await s.all()).toHaveLength(0);
    expect((await s.cats()).some((c) => c.name === "Kopi Uji")).toBe(false);
  });
  it("Nothing readable on the server: no amount, note, or new category name in any table", async () => {
    const s = await setup();
    await s.run(FILE);
    const hits: string[] = [];
    // Only this account's rows: among the tens of thousands of random ids of other tests, seven digits can turn up by chance.
    for (const [t, owner] of [["users", "id"], ["sessions", "user_id"], ["vault", "user_id"], ["entries", "user_id"]]) {
      const { rows } = await admin.query(`select * from ${t} where ${owner} = $1`, [s.a.first.client.userId]);
      expect(rows.length, t).toBeGreaterThan(0);
      for (const row of rows) {
        for (const [col, val] of Object.entries(row)) {
          const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
          for (const needle of ["3141592", "2718281", "sate-uji", "Kopi Uji", "id-sate"]) if (bytes.includes(Buffer.from(needle))) hits.push(`${t}.${col}:${needle}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("Duplicates are not imported twice (client layer)", () => {
  it("Same file twice adds nothing", async () => {
    const s = await setup();
    await s.run(FILE);
    const second = await s.run(FILE);
    expect([second.ready.length, second.duplicates]).toEqual([0, 4]);
    expect(await s.all()).toHaveLength(4);
  });
  it("No collision across accounts: both import the same file", async () => {
    const one = await setup();
    const two = await setup();
    await one.run(FILE);
    await two.run(FILE);
    expect(await one.all()).toHaveLength(4);
    expect(await two.all(two.a.first)).toHaveLength(4);
  });
});

describe("Imports use the normal save path and respect limits (client layer)", () => {
  it("Account limit: a plan over the limit is refused and nothing is saved", async () => {
    const s = await setup();
    const prep = await prepareImport(s.a.first.client, [], await s.cats(), FILE, NOW);
    if (!prep.ok) throw new Error("prep");
    const r = await commitImport(s.a.first.client, s.change, s.save, { ...prep.plan, overLimit: true }, 1);
    expect(r).toEqual({ ok: false, reason: "refused" });
    expect(await s.store.all()).toHaveLength(0);
    expect((await s.cats()).some((c) => c.name === "Kopi Uji")).toBe(false);
  });
  it("Offline start: needs a connection and saves nothing", async () => {
    const s = await setup();
    const cats = await s.cats();
    s.a.first.offline.on = true;
    const prep = await prepareImport(s.a.first.client, [], cats, FILE, NOW);
    expect(prep).toEqual({ ok: false, reason: "network" });
  });
});

describe("Progress and interruptions are safe (client layer)", () => {
  it("Interrupted halfway, importing the same file again completes without duplicates", async () => {
    const s = await setup();
    const rows = ["tanggal,jenis,kategori,jumlah,catatan,id", ...Array.from({ length: 60 }, (_, k) => `2026-12-01,keluar,Makan,${k + 1},x,row-${k}`)].join("\n");
    const prep = await prepareImport(s.a.first.client, [], await s.cats(), rows, NOW);
    if (!prep.ok) throw new Error("prep");
    let n = 0;
    const flaky = async (op: Parameters<typeof enqueueOp>[1]) => {
      if (++n > 30) throw new Error("dropped");
      await s.save(op);
    };
    await expect(commitImport(s.a.first.client, s.change, flaky, prep.plan, 1)).rejects.toThrow("dropped");
    await replay(s.a.first.client, s.store);
    expect(await s.all()).toHaveLength(30); // 30 were queued before the failure
    const again = await s.run(rows);
    expect([again.ready.length, again.duplicates]).toEqual([30, 30]);
    expect(await s.all()).toHaveLength(60);
  });
  it("waitSent returns 0 once the queue is empty", async () => {
    const s = await setup();
    const prep = await prepareImport(s.a.first.client, [], await s.cats(), FILE, NOW);
    if (!prep.ok) throw new Error("prep");
    const done = await commitImport(s.a.first.client, s.change, s.save, prep.plan, 1);
    if (!done.ok) throw new Error("commit");
    const sending = replay(s.a.first.client, s.store);
    expect(await waitSent(s.store, done.ids, undefined, 5000, 20)).toBe(0);
    await sending;
  });
});
