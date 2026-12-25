import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { indexedDbQueueStore } from "@/lib/client/queue-store";
import type { QueueOp } from "@/lib/domain/queue";

const op = (id: string, ts = 1): QueueOp => ({ id, kind: "put", occurredOn: "2026-12-20", ciphertext: "AAAA", keyVersion: 1, isNew: true, ts }) as QueueOp;

type Shape = { stores: Record<string, IDBObjectStoreParameters | undefined>; fill?: (t: IDBTransaction) => void };

function make(name: string, { stores, fill }: Shape): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      for (const [s, o] of Object.entries(stores)) req.result.createObjectStore(s, o);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const t = req.result.transaction(Object.keys(stores), "readwrite");
      fill?.(t);
      t.oncomplete = () => {
        req.result.close();
        resolve();
      };
    };
  });
}

function records(name: string, store: string): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const g = req.result.transaction(store).objectStore(store).getAll();
      g.onsuccess = () => {
        req.result.close();
        resolve(g.result);
      };
    };
  });
}

const v3 = (ops: QueueOp[], owner = "u1") =>
  make("kas-queue", {
    stores: { ops: { keyPath: "id" }, meta: undefined },
    fill: (t) => {
      ops.forEach((o) => t.objectStore("ops").put(o));
      t.objectStore("meta").put(owner, "owner");
      t.objectStore("meta").put("copy", "vault");
    },
  });

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));

describe("Leftovers of earlier versions do not block the app", () => {
  it("Clean device: works, and no kas-queue database is created", async () => {
    const s = indexedDbQueueStore();
    expect(await s.owner()).toBeNull();
    await s.put(op("a"));
    expect(await s.all()).toEqual([op("a")]);
    expect((await indexedDB.databases()).map((d) => d.name)).toEqual(["kas-outbox"]);
  });

  it("v2 queue on the device: works, and the v2 records are still there, also after sign-out", async () => {
    await make("kas-queue", { stores: { ops: { keyPath: "entryId" } }, fill: (t) => t.objectStore("ops").put({ entryId: "lama", kind: "delete", seq: 1 }) });
    const s = indexedDbQueueStore();
    await s.setOwner("u1");
    expect(await s.owner()).toBe("u1");
    expect(await s.all()).toEqual([]);
    await s.clear();
    expect(await records("kas-queue", "ops")).toEqual([{ entryId: "lama", kind: "delete", seq: 1 }]);
  });

  it("Pending v3 entry survives the update: operations, owner, and vault copy move once", async () => {
    await v3([op("a"), op("b")]);
    const s = indexedDbQueueStore();
    expect((await s.all()).map((o) => o.id)).toEqual(["a", "b"]);
    expect(await s.owner()).toBe("u1");
    expect(await s.vaultCopy()).toBe("copy");
    expect(await records("kas-queue", "ops")).toEqual([]);
    await s.remove("a");
    expect((await indexedDbQueueStore().all()).map((o) => o.id)).toEqual(["b"]);
  });

  it("Pending v3 entry survives an interrupted move: running again keeps the newer operation", async () => {
    const s = indexedDbQueueStore();
    await s.setOwner("u1");
    await s.put(op("a", 5));
    await s.put(op("b", 1));
    await v3([op("a", 2), op("b", 9), op("c", 3)]);
    const all = await indexedDbQueueStore().all();
    expect(all.map((o) => [o.id, o.ts])).toEqual([["a", 5], ["b", 9], ["c", 3]]);
  });

  it("Pending work of another account is neither mixed in nor removed", async () => {
    await indexedDbQueueStore().setOwner("u2");
    await v3([op("a")], "u1");
    const s = indexedDbQueueStore();
    expect(await s.all()).toEqual([]);
    expect(await s.owner()).toBe("u2");
    expect(await records("kas-queue", "ops")).toHaveLength(1);
  });
});

describe("The seen state survives being offline", () => {
  it("The device marker is stored next to the queue owner and goes with the account's local data", async () => {
    const s = indexedDbQueueStore();
    expect(await s.guideClosed()).toBe(false);
    await s.setGuideClosed(true);
    expect(await indexedDbQueueStore().guideClosed()).toBe(true);
    await s.setGuideClosed(false);
    expect(await s.guideClosed()).toBe(false);
    await s.setGuideClosed(true);
    await s.clear();
    expect(await s.guideClosed()).toBe(false);
  });
});
