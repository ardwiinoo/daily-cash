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

/** Record the operation durably BEFORE any network attempt, collapsing it with an earlier one for the same entry. */
export async function enqueueOp(store: QueueStore, op: QueueOp): Promise<void> {
  const before = asQueue(await store.all());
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

/** Sends pending operations oldest first. Stops at the first one that should be kept so order is preserved. */
export function replay(ctx: Ctx, store: QueueStore): Promise<ReplayResult> {
  if (running) return running;
  running = (async () => {
    const result: ReplayResult = { sent: 0, dropped: [], kept: 0 };
    for (const op of ordered(asQueue(await store.all()))) {
      const outcome = classify(await send(ctx, op));
      if (outcome === "keep") {
        result.kept = (await store.all()).length;
        break;
      }
      await store.remove(op.id);
      if (outcome === "remove") result.sent++;
      else result.dropped.push(op.id);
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
