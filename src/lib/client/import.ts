import { newCategoryId, type Category } from "@/lib/domain/categories";
import { planImport, readCsv, type Plan, type Read } from "@/lib/domain/import-csv";
import type { QueueOp } from "@/lib/domain/queue";
import type { VaultContent } from "@/lib/domain/vault-model";
import type { Ctx } from "./ctx";
import { loadAll, newEntryId, sealEntry } from "./entries";
import type { QueueStore } from "./queue-store";
import type { Mutation } from "./vault";

type Change = (fn: (v: VaultContent) => { ok: true; value: VaultContent } | { ok: false; reason: string }) => Promise<Mutation>;
type Save = (op: QueueOp) => Promise<void>;

export type Prepared = { ok: true; plan: Plan } | { ok: false; reason: "network" | "failed" } | { ok: false; reason: "file"; error: Extract<Read, { ok: false }> };

/** Reads the file text, loads what the account already holds, and works out what would be saved. Saves nothing. */
export async function prepareImport(ctx: Ctx, queue: QueueOp[], cats: Category[], text: string, nowIso: string, onPage?: (n: number) => void): Promise<Prepared> {
  const read = readCsv(text);
  if (!read.ok) return { ok: false, reason: "file", error: read };
  const all = await loadAll(ctx, queue, onPage);
  if (!all.ok) return { ok: false, reason: all.reason === "network" ? "network" : "failed" };
  return { ok: true, plan: planImport({ read, cats, existing: all.entries, userId: ctx.userId, nowIso, newId: newEntryId, newCatId: newCategoryId }) };
}

export type Committed = { ok: true; ids: string[] } | { ok: false; reason: "network" | "failed" | "refused" };

/**
 * Creates the new categories first (one vault write, re-applied on conflict), then seals the rows in small chunks
 * and hands them to the normal offline queue. Ids are stable, so a rerun after an interruption only adds what is missing.
 */
export async function commitImport(ctx: Ctx, change: Change, save: Save, plan: Plan, nowMs: number, onProgress?: (done: number, total: number) => void): Promise<Committed> {
  if (plan.overLimit) return { ok: false, reason: "refused" };
  const remap = new Map<string, string>();
  if (plan.newCategories.length > 0) {
    const r = await change((v) => {
      const list = [...v.categories];
      for (const c of plan.newCategories) {
        const same = list.find((x) => !x.archived && x.type === c.type && x.name.trim().toLocaleLowerCase("id-ID") === c.name.toLocaleLowerCase("id-ID"));
        if (same) remap.set(c.id, same.id);
        else if (list.length < 30) list.push(c);
        else remap.set(c.id, list.find((x) => !x.archived && (x.type === c.type || x.type === "both"))?.id ?? c.id);
      }
      return { ok: true, value: { ...v, categories: list } };
    });
    if (!r.ok) return { ok: false, reason: r.reason === "network" ? "network" : "failed" };
  }
  const ids: string[] = [];
  const CHUNK = 25;
  for (let i = 0; i < plan.ready.length; i += CHUNK) {
    const ops = await Promise.all(
      plan.ready.slice(i, i + CHUNK).map((row) => sealEntry(ctx, row.id, row.date, { ...row.content, cat: remap.get(row.content.cat) ?? row.content.cat }, false, nowMs)),
    );
    for (const op of ops) {
      await save(op);
      ids.push(op.id);
    }
    onProgress?.(Math.min(i + CHUNK, plan.ready.length), plan.ready.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return { ok: true, ids };
}

/** Waits until none of the ids is still queued. Gives up (returning how many remain) when nothing was sent for `stallMs`. */
export async function waitSent(store: QueueStore, ids: string[], onLeft?: (n: number) => void, stallMs = 15_000, pollMs = 400): Promise<number> {
  const mine = new Set(ids);
  let last = Infinity;
  let since = Date.now();
  for (;;) {
    const left = (await store.all()).filter((o) => mine.has(o.id)).length;
    onLeft?.(left);
    if (left === 0) return 0;
    if (left < last) {
      last = left;
      since = Date.now();
    } else if (Date.now() - since > stallMs) return left;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
