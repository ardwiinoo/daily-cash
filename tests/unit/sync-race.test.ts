// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Ctx } from "@/lib/client/ctx";
import { memoryQueueStore, type QueueStore } from "@/lib/client/queue-store";
import { enqueueOp, replay } from "@/lib/client/sync";
import type { QueueOp } from "@/lib/domain/queue";

const PUT: QueueOp = { id: "a", kind: "put", occurredOn: "2026-12-01", keyVersion: 1, ciphertext: "eA==", ts: 1, isNew: true };
const UNDO: QueueOp = { id: "a", kind: "delete", ts: 2 };
const wait = (n: number) => new Promise((r) => setTimeout(r, n));

/** Every storage access takes a moment, as IndexedDB does. */
const slow = (s: QueueStore): QueueStore => ({
  ...s,
  all: async () => { const r = await s.all(); await wait(3); return r; },
  remove: async (id) => { await wait(3); await s.remove(id); },
  put: async (op) => { await wait(3); await s.put(op); },
});

describe("Undo right after saving", () => {
  it("At whatever moment the undo falls, the server ends without the entry", async () => {
    for (let at = 0; at <= 40; at += 1) {
      const server = new Set<string>();
      const http = async (method: string) => {
        await wait(4);
        if (method === "PUT") server.add("a");
        else server.delete("a");
        await wait(4);
        return { status: 200 };
      };
      const ctx = { http, userId: "u" } as unknown as Ctx;
      const store = slow(memoryQueueStore());
      await enqueueOp(store, PUT);
      const sending = replay(ctx, store);
      await wait(at);
      await enqueueOp(store, UNDO);
      await sending;
      await replay(ctx, store);
      expect([at, server.size, (await store.all()).length]).toEqual([at, 0, 0]);
    }
  });
});
