import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { erase } from "@/lib/client/erase";
import { loadAll, loadMonth, newEntryId, sealEntry } from "@/lib/client/entries";
import { memoryQueueStore } from "@/lib/client/queue-store";
import { bindQueue, enqueueOp, replay } from "@/lib/client/sync";
import { ensureVault, mutateVault, readVault } from "@/lib/client/vault";
import { entryAad, vaultAad } from "@/lib/crypto/aad";
import { fromBase64 } from "@/lib/crypto/encoding";
import { seal } from "@/lib/crypto/envelope";
import { addCategory } from "@/lib/domain/categories";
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

const addCat = (name: string) => (v: import("@/lib/domain/vault-model").VaultContent) => {
  const r = addCategory(v.categories, { name, type: "out" }, name.toLowerCase().padEnd(8, "0").slice(0, 8));
  return r.ok ? { ok: true as const, value: { ...v, categories: r.value } } : { ok: false as const, reason: r.reason };
};
const rows = async (userId: string) => (await admin.query("select count(*)::int as n from entries where user_id = $1", [userId])).rows[0].n as number;
const put = async (d: ReturnType<typeof newAccount> extends Promise<infer T> ? T : never, over: Partial<{ amt: number; note: string; date: string; id: string }> = {}) => {
  const id = over.id ?? newEntryId();
  const op = await sealEntry(d.first.client, id, over.date ?? "2026-12-20", { amt: over.amt ?? 15000, type: "out", cat: "makan000", note: over.note ?? "bakso", ts: "2026-12-20T05:00:00.000Z" }, true, Date.now());
  return { id, op };
};

describe("First use creates the vault", () => {
  it("Two devices opening at once end up with one set of default categories", async () => {
    const a = await newAccount(server, admin);
    const b = a.second();
    const [x, y] = await Promise.all([ensureVault(a.first.client), ensureVault(b.client)]);
    expect(x.ok && y.ok).toBe(true);
    const [rx, ry] = await Promise.all([readVault(a.first.client), readVault(b.client)]);
    if (!rx.ok || !ry.ok) throw new Error("vault unreadable");
    expect(rx.state.content.categories.map((c) => c.id)).toEqual(ry.state.content.categories.map((c) => c.id));
    expect(rx.state.content.categories).toHaveLength(9);
  });
});

describe("Vault edits survive concurrent devices", () => {
  it("Different names added at the same time both survive", async () => {
    const a = await newAccount(server, admin);
    const b = a.second();
    await ensureVault(a.first.client);
    const [x, y] = await Promise.all([mutateVault(a.first.client, addCat("Kopi")), mutateVault(b.client, addCat("Pulsa"))]);
    expect(x.ok && y.ok).toBe(true);
    const r = await readVault(a.first.client);
    if (!r.ok) throw new Error("unreadable");
    const names = r.state.content.categories.map((c) => c.name);
    expect(names).toContain("Kopi");
    expect(names).toContain("Pulsa");
  });
  it("The same name added at the same time: one wins, the other is told it exists", async () => {
    const a = await newAccount(server, admin);
    const b = a.second();
    await ensureVault(a.first.client);
    const out = await Promise.all([mutateVault(a.first.client, addCat("Kopi")), mutateVault(b.client, addCat("Kopi"))]);
    expect(out.filter((o) => o.ok)).toHaveLength(1);
    const lost = out.find((o) => !o.ok);
    expect(lost).toMatchObject({ ok: false, reason: "refused", detail: "duplicate" });
    const r = await readVault(a.first.client);
    if (!r.ok) throw new Error("unreadable");
    expect(r.state.content.categories.filter((c) => c.name === "Kopi")).toHaveLength(1);
  });
  it("Unknown fields written by a newer version are kept", async () => {
    const a = await newAccount(server, admin);
    await ensureVault(a.first.client);
    await mutateVault(a.first.client, (v) => ({ ok: true, value: { ...v, future: { x: 1 } } }));
    await mutateVault(a.first.client, addCat("Kopi"));
    const r = await readVault(a.first.client);
    if (!r.ok) throw new Error("unreadable");
    expect(r.state.content.future).toEqual({ x: 1 });
  });
  it("An unreadable vault is never overwritten", async () => {
    const a = await newAccount(server, admin);
    // A vault sealed with a different key (e.g. another phrase) cannot be opened here.
    const other = await newAccount(server, admin);
    await ensureVault(other.first.client);
    const blob = (await admin.query("select blob, version from vault where user_id = $1", [other.account.userId])).rows[0];
    await admin.query("insert into vault (user_id, blob, version) values ($1, $2, 1)", [a.account.userId, blob.blob]);
    const out = await mutateVault(a.first.client, addCat("Kopi"));
    expect(out).toMatchObject({ ok: false, reason: "unreadable" });
    const after = (await admin.query("select blob from vault where user_id = $1", [a.account.userId])).rows[0].blob as Buffer;
    expect(after.equals(blob.blob)).toBe(true);
  });
  it("A vault from the same account but bound to another user id is unreadable (AAD)", async () => {
    const a = await newAccount(server, admin);
    const forged = await seal(a.key, new TextEncoder().encode('{"v":1,"name":"","categories":[]}'), vaultAad("11111111-1111-4111-8111-111111111111", 1, 1));
    await admin.query("insert into vault (user_id, blob, version) values ($1, $2, 1)", [a.account.userId, Buffer.from(forged)]);
    expect(await readVault(a.first.client)).toMatchObject({ ok: false, reason: "unreadable" });
  });
});

describe("Entries round trip and the server sees only ciphertext", () => {
  it("Seal, store, list, open: the amount and note come back, and the stored bytes contain neither", async () => {
    const a = await newAccount(server, admin);
    const note = "CATATAN-RAHASIA-123";
    const { id, op } = await put(a, { amt: 98765, note });
    const store = memoryQueueStore();
    await bindQueue(store, a.account.userId);
    await enqueueOp(store, op);
    expect((await replay(a.first.client, store)).sent).toBe(1);
    const m = await loadMonth(a.first.client, "2026-12-01", []);
    if (!m.ok) throw new Error("load failed");
    expect(m.entries).toHaveLength(1);
    expect(m.entries[0]).toMatchObject({ id, content: { amt: 98765, note } });
    const raw = (await admin.query("select ciphertext from entries where id = $1", [id])).rows[0].ciphertext as Buffer;
    expect(raw.includes(Buffer.from(note))).toBe(false);
    expect(raw.includes(Buffer.from("98765"))).toBe(false);
  });
  it("Plaintext never leaves the device: nothing sent over http contains the note, amount or category name", async () => {
    const a = await newAccount(server, admin);
    await ensureVault(a.first.client);
    await mutateVault(a.first.client, addCat("KategoriRahasia"));
    const { op } = await put(a, { amt: 424242, note: "RAHASIA-XYZ" });
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await replay(a.first.client, store);
    const wire = JSON.stringify(a.first.sent);
    for (const needle of ["RAHASIA-XYZ", "424242", "KategoriRahasia"]) expect(wire).not.toContain(needle);
  });
  it("A ciphertext moved to another entry id is unreadable (AAD binds the id)", async () => {
    const a = await newAccount(server, admin);
    const one = await put(a);
    const two = newEntryId();
    const store = memoryQueueStore();
    await enqueueOp(store, { ...one.op, id: two });
    await replay(a.first.client, store);
    const m = await loadMonth(a.first.client, "2026-12-01", []);
    if (!m.ok) throw new Error("load failed");
    expect(m.entries.find((e) => e.id === two)?.content).toBeNull();
  });
  it("A bit flipped in a stored ciphertext is shown as unreadable, not as an error", async () => {
    const a = await newAccount(server, admin);
    const { id, op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await replay(a.first.client, store);
    const bytes = fromBase64(op.ciphertext!)!;
    bytes[bytes.length - 1] ^= 1;
    await admin.query("update entries set ciphertext = $2 where id = $1", [id, Buffer.from(bytes)]);
    const all = await loadAll(a.first.client, []);
    if (!all.ok) throw new Error("load failed");
    expect(all.entries[0].content).toBeNull();
  });
  it("Unreadable shape (valid ciphertext, wrong content) is unreadable too", async () => {
    const a = await newAccount(server, admin);
    const id = newEntryId();
    const sealed = await seal(a.key, new TextEncoder().encode('{"v":1,"amt":-5}'), entryAad(a.account.userId, id, 1, 1));
    await admin.query("insert into entries (id, user_id, occurred_on, ciphertext, key_version) values ($1, $2, '2026-12-20', $3, 1)", [id, a.account.userId, Buffer.from(sealed)]);
    const all = await loadAll(a.first.client, []);
    if (!all.ok) throw new Error("load failed");
    expect(all.entries[0].content).toBeNull();
  });
  it("Loads more than one page (500 per request)", async () => {
    const a = await newAccount(server, admin);
    const store = memoryQueueStore();
    for (let i = 0; i < 520; i++) {
      const { op } = await put(a, { amt: i + 1, date: "2026-12-20" });
      await enqueueOp(store, op);
    }
    await replay(a.first.client, store);
    const pages: number[] = [];
    const all = await loadAll(a.first.client, [], (n) => pages.push(n));
    if (!all.ok) throw new Error("load failed");
    expect(all.entries).toHaveLength(520);
    expect(pages).toEqual([500, 520]);
  }, 60_000);
});

describe("History reflects pending changes", () => {
  it("A pending put shows with a mark, a pending delete hides the entry, offline load still works", async () => {
    const a = await newAccount(server, admin);
    const sent = await put(a, { note: "sudah terkirim" });
    const store = memoryQueueStore();
    await enqueueOp(store, sent.op);
    await replay(a.first.client, store);
    const pending = await put(a, { note: "menunggu" });
    await enqueueOp(store, pending.op);
    await enqueueOp(store, { id: sent.id, kind: "delete", ts: Date.now() });
    a.first.offline.on = true;
    const m = await loadMonth(a.first.client, "2026-12-01", await store.all());
    if (!m.ok) throw new Error("load failed");
    expect(m.offline).toBe(true);
    expect(m.entries.map((e) => [e.content?.note, e.pending ?? false])).toEqual([["menunggu", true]]);
  });
});

describe("Replay is idempotent and ordered", () => {
  it("Replaying the same operation twice gives one row", async () => {
    const a = await newAccount(server, admin);
    const { op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await replay(a.first.client, store);
    await enqueueOp(store, { ...op, isNew: false });
    await replay(a.first.client, store);
    expect(await rows(a.account.userId)).toBe(1);
  });
  it("Offline then online: nothing is lost and the queue empties", async () => {
    const a = await newAccount(server, admin);
    const store = memoryQueueStore();
    a.first.offline.on = true;
    for (let i = 0; i < 3; i++) await enqueueOp(store, (await put(a, { amt: i + 1 })).op);
    const first = await replay(a.first.client, store);
    expect(first.sent).toBe(0);
    expect(await store.all()).toHaveLength(3);
    a.first.offline.on = false;
    expect((await replay(a.first.client, store)).sent).toBe(3);
    expect(await store.all()).toHaveLength(0);
    expect(await rows(a.account.userId)).toBe(3);
  });
  it("A delete queued after a put is applied after it", async () => {
    const a = await newAccount(server, admin);
    const { id, op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await replay(a.first.client, store);
    await enqueueOp(store, { id, kind: "delete", ts: Date.now() });
    await replay(a.first.client, store);
    expect(await rows(a.account.userId)).toBe(0);
  });
  it("Create then delete while offline sends nothing", async () => {
    const a = await newAccount(server, admin);
    const { id, op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await enqueueOp(store, { id, kind: "delete", ts: Date.now() });
    expect(await store.all()).toHaveLength(0);
  });
});

describe("Undo reaches the server even while the create is being sent", () => {
  it("A delete queued during the send is kept and sent next", async () => {
    const a = await newAccount(server, admin);
    const { id, op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    const real = a.first.client.http;
    let injected = false;
    const client = {
      ...a.first.client,
      http: (async (method: string, path: string, body?: unknown) => {
        const out = await real(method, path, body);
        if (method === "PUT" && !injected) {
          injected = true;
          await enqueueOp(store, { id, kind: "delete", ts: Date.now() + 1 }); // the user pressed Urungkan
        }
        return out;
      }) as typeof real,
    };
    await replay(client, store);
    expect(await store.all()).toHaveLength(0);
    expect(await rows(a.account.userId)).toBe(0);
  });
});

describe("Rejected entry", () => {
  it("A 4xx answer drops the operation and reports it, while later ones still go out", async () => {
    const a = await newAccount(server, admin);
    const bad = { ...(await put(a)).op, occurredOn: "2026-02-30", ts: 1 }; // not a real date: the server answers 400
    const good = (await put(a)).op;
    const store = memoryQueueStore();
    await enqueueOp(store, bad);
    await enqueueOp(store, { ...good, ts: 2 });
    const r = await replay(a.first.client, store);
    expect(r.dropped).toEqual([bad.id]);
    expect(r.sent).toBe(1);
    expect(await store.all()).toHaveLength(0);
    expect(await rows(a.account.userId)).toBe(1);
  });
  it("A signed-out session (401) keeps the work", async () => {
    const a = await newAccount(server, admin);
    const { op } = await put(a);
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    await admin.query("delete from sessions where user_id = $1", [a.account.userId]);
    const r = await replay(a.first.client, store);
    expect(r.sent).toBe(0);
    expect(await store.all()).toHaveLength(1);
  });
});

describe("Queue holds no plaintext", () => {
  it("A stored operation has only ids, dates, key version and base64 ciphertext", async () => {
    const a = await newAccount(server, admin);
    const { op } = await put(a, { note: "NOTE-QUEUE-CANARY", amt: 777001 });
    const store = memoryQueueStore();
    await enqueueOp(store, op);
    const dump = JSON.stringify(await store.all());
    expect(dump).not.toContain("NOTE-QUEUE-CANARY");
    expect(dump).not.toContain("777001");
    expect(dump).not.toContain("makan000");
    expect(Object.keys((await store.all())[0]).sort()).toEqual(["ciphertext", "id", "isNew", "keyVersion", "kind", "occurredOn", "ts"]);
  });
});

describe("Queue belongs to the signed-in account", () => {
  it("Another account's operations are discarded when a different user signs in", async () => {
    const a = await newAccount(server, admin);
    const b = await newAccount(server, admin);
    const store = memoryQueueStore();
    await bindQueue(store, a.account.userId);
    await enqueueOp(store, (await put(a)).op);
    await bindQueue(store, b.account.userId);
    expect(await store.all()).toHaveLength(0);
    expect(await store.owner()).toBe(b.account.userId);
    await bindQueue(store, b.account.userId); // same account again keeps what is there
    await enqueueOp(store, (await put(b)).op);
    await bindQueue(store, b.account.userId);
    expect(await store.all()).toHaveLength(1);
  });
});

describe("Delete all data and delete account on the client", () => {
  it("Delete data: the server is emptied and the local queue is cleared", async () => {
    const a = await newAccount(server, admin);
    const store = memoryQueueStore();
    await bindQueue(store, a.account.userId);
    await enqueueOp(store, (await put(a)).op);
    await replay(a.first.client, store);
    a.first.offline.on = true;
    await enqueueOp(store, (await put(a)).op);
    a.first.offline.on = false;
    const r = await erase(a.first.client.http, store, "data");
    expect(r.ok).toBe(true);
    expect(await store.all()).toHaveLength(0);
    expect(await rows(a.account.userId)).toBe(0);
    expect(await readVault(a.first.client)).toMatchObject({ ok: false, reason: "missing" });
  });
  it("Delete account: the user is gone and the queue is cleared", async () => {
    const a = await newAccount(server, admin);
    const store = memoryQueueStore();
    await enqueueOp(store, (await put(a)).op);
    const r = await erase(a.first.client.http, store, "account");
    expect(r.ok).toBe(true);
    expect(await store.all()).toHaveLength(0);
    expect((await admin.query("select count(*)::int as n from users where id = $1", [a.account.userId])).rows[0].n).toBe(0);
  });
  it("A refused deletion keeps the local queue", async () => {
    const a = await newAccount(server, admin);
    const store = memoryQueueStore();
    await enqueueOp(store, (await put(a)).op);
    a.first.offline.on = true;
    const r = await erase(a.first.client.http, store, "data");
    expect(r.ok).toBe(false);
    expect(await store.all()).toHaveLength(1);
  });
});

