/** Pure rules of the offline queue: at most one operation per entry id. Only ciphertext is stored. */
export type QueueOp = {
  id: string;
  kind: "put" | "delete";
  occurredOn?: string;
  keyVersion?: number;
  ciphertext?: string; // base64
  ts: number;
  /** True while the server has never seen this entry (created offline). */
  isNew?: boolean;
};

export type Queue = Record<string, QueueOp>;

export function enqueue(queue: Queue, op: QueueOp): Queue {
  const next = { ...queue };
  const old = queue[op.id];
  if (op.kind === "delete") {
    if (old?.kind === "put" && old.isNew) delete next[op.id]; // never sent: nothing to delete
    else next[op.id] = { id: op.id, kind: "delete", ts: op.ts };
    return next;
  }
  // A put replaces whatever was there. It stays "new" if the earlier put was never sent.
  next[op.id] = { ...op, isNew: old?.kind === "put" ? old.isNew : op.isNew };
  return next;
}

export type Outcome = "remove" | "keep" | "drop";

/** What to do with an operation after the server answered (or the network failed: status 0). */
export function classify(status: number): Outcome {
  if (status >= 200 && status < 300) return "remove";
  // 401 means the session ended: keep the work until the same account signs in again.
  if (status === 0 || status === 401 || status === 429 || status >= 500) return "keep";
  return "drop";
}

export const ordered = (queue: Queue): QueueOp[] => Object.values(queue).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));

/** Seconds to wait before the next attempt: 5, 15, 60, then 60. */
export const backoffSeconds = (attempt: number): number => [5, 15, 60][Math.min(attempt, 2)];
