import { classify, enqueue, ordered, type Queue, type QueueOp } from "@/lib/domain/queue";
import type { Ctx } from "./ctx";
import type { QueueStore } from "./queue-store";

export type ReplayResult = { sent: number; dropped: string[]; kept: number };

const asQueue = (ops: QueueOp[]): Queue => Object.fromEntries(ops.map((o) => [o.id, o]));

/** Make sure the queue on this device belongs to the signed-in account; another account's work is discarded. */
export async function bindQueue(store: QueueStore, userId: string): Promise<void> {
  const owner = await store.owner();
  if (owner === userId) return;
  await store.clear();
  await store.setOwner(userId);
}

/** Ids being sent right now. An undo that arrives meanwhile must still reach the server. */
const inflight = new Set<string>();

/** Record the operation durably BEFORE any network attempt, collapsing it with an earlier one for the same entry. */
export async function enqueueOp(store: QueueStore, op: QueueOp): Promise<void> {
  let before = asQueue(await store.all());
  // A create that is already on its way is no longer "never sent": a delete must stay queued.
  if (inflight.has(op.id) && before[op.id]) before = { ...before, [op.id]: { ...before[op.id], isNew: false } };
  const after = enqueue(before, op);
  if (!after[op.id]) await store.remove(op.id);
  else await store.put(after[op.id]);
}

async function send(ctx: Ctx, op: QueueOp): Promise<number> {
  const r =
    op.kind === "delete"
      ? await ctx.http("DELETE", `/api/entries/${op.id}`)
      : await ctx.http("PUT", `/api/entries/${op.id}`, { occurred_on: op.occurredOn, key_version: op.keyVersion, ciphertext: op.ciphertext });
  return r.status;
}

let running: Promise<ReplayResult> | null = null;

/**
 * Sends pending operations oldest first and stops at the first one that should be kept, so order is preserved.
 * It loops until the queue is quiet, so work added while sending is picked up too.
 */
export function replay(ctx: Ctx, store: QueueStore): Promise<ReplayResult> {
  if (running) return running;
  running = (async () => {
    const result: ReplayResult = { sent: 0, dropped: [], kept: 0 };
    for (;;) {
      const ops = ordered(asQueue(await store.all()));
      if (ops.length === 0) break;
      let stop = false;
      for (const op of ops) {
        inflight.add(op.id);
        let outcome;
        try {
          outcome = classify(await send(ctx, op));
        } finally {
          inflight.delete(op.id);
        }
        if (outcome === "keep") {
          result.kept = (await store.all()).length;
          stop = true;
          break;
        }
        // Remove only if nobody replaced the operation while it was being sent.
        const now = (await store.all()).find((o) => o.id === op.id);
        if (now && now.ts === op.ts && now.kind === op.kind) await store.remove(op.id);
        if (outcome === "remove") result.sent++;
        else result.dropped.push(op.id);
      }
      if (stop) break;
    }
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Wipes everything local that belongs to the account: used on sign-out and both delete actions. */
export async function clearLocal(store: QueueStore): Promise<void> {
  await store.clear();
}
