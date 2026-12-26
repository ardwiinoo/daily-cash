import { activeFor, type Category } from "@/lib/domain/categories";
import { addDays, monthRange } from "@/lib/domain/dates";
import { cleanSkips, dropSub, putBackSub, subEntryId, skipKey, type Charge, type DroppedSub, type PaidMap, type Subscription } from "@/lib/domain/subscriptions";
import type { QueueOp } from "@/lib/domain/queue";
import type { Ctx } from "./ctx";
import { fetchRange, mergePending, openAll, sealEntry } from "./entries";
import type { Mutation } from "./vault";
import type { VaultContent } from "@/lib/domain/vault-model";

/**
 * Which charges have a real record: every readable entry whose id is a subscription id.
 * Looks back about 90 days (the 60-day window plus a margin) up to today. `offline` means the server was
 * unreachable and only queued changes are known.
 */
export async function loadPaid(ctx: Ctx, queue: QueueOp[], today: string): Promise<{ ok: true; paid: PaidMap; paidOn: ReadonlyMap<string, string>; offline: boolean } | { ok: false }> {
  const from = monthRange(addDays(today, -90)).from;
  const f = await fetchRange(ctx, from, today);
  if (!f.ok && f.reason !== "network") return { ok: false };
  const server = f.ok ? await openAll(ctx, f.items) : [];
  const entries = await mergePending(ctx, server, queue, (d) => d >= from && d <= today);
  const paid = new Map<string, number>();
  const paidOn = new Map<string, string>();
  for (const e of entries) {
    if (e.content && e.content.sub && e.content.type === "out") {
      paid.set(e.id, e.content.amt);
      paidOn.set(e.id, e.occurredOn);
    }
  }
  return { ok: true, paid, paidOn, offline: !f.ok };
}

/** The subscription's category when usable, otherwise the first active expense category. */
export function resolveCategory(cats: Category[], wanted: string): string {
  const exact = activeFor(cats, "out").find((c) => c.id === wanted);
  return (exact ?? activeFor(cats, "out")[0])?.id ?? wanted;
}

type Save = (op: QueueOp) => Promise<void>;
type Change = (fn: (v: VaultContent) => { ok: true; value: VaultContent } | { ok: false; reason: string }) => Promise<Mutation>;

/** Creates (or overwrites) the real record for a charge. The id is deterministic, so two devices merge into one row. */
export async function markPaid(ctx: Ctx, save: Save, cats: Category[], c: Charge, amt: number, date: string, now: { ts: string; ms: number }): Promise<string> {
  const id = subEntryId(c.sub.id, c.period);
  // isNew is false on purpose: another device may already have sent this id, so a later undo must still reach the server.
  const op = await sealEntry(ctx, id, date, { amt, type: "out", cat: resolveCategory(cats, c.sub.cat), note: c.sub.name, ts: now.ts, sub: { id: c.sub.id, period: c.period } }, false, now.ms);
  await save(op);
  return id;
}

export const undoPaid = (save: Save, c: Charge, ms: number) => save({ id: subEntryId(c.sub.id, c.period), kind: "delete", ts: ms });

export const setSkip = (change: Change, c: Charge, on: boolean, today: string) =>
  change((v) => {
    const skips = cleanSkips(v.skips, today);
    if (on) skips[skipKey(c.sub.id, c.period)] = true;
    else delete skips[skipKey(c.sub.id, c.period)];
    return { ok: true, value: { ...v, skips } };
  });

export const saveSub = (change: Change, sub: Subscription, isNew: boolean) =>
  change((v) => {
    if (isNew && v.subs.some((s) => s.id === sub.id)) return { ok: false, reason: "duplicate_id" };
    return { ok: true, value: { ...v, subs: isNew ? [...v.subs, sub] : v.subs.map((s) => (s.id === sub.id ? sub : s)) } };
  });

/** Deletes a subscription. `removed` is what was in the newest vault, for undo; null when it was already gone. */
export async function deleteSub(change: Change, id: string): Promise<{ ok: true; removed: DroppedSub | null } | { ok: false; reason: string }> {
  let removed: DroppedSub | null = null;
  const r = await change((v) => {
    const d = dropSub(v, id);
    removed = d.removed;
    return { ok: true, value: { ...v, subs: d.subs, skips: d.skips } };
  });
  return r.ok ? { ok: true, removed } : { ok: false, reason: r.reason };
}

export const restoreSub = (change: Change, removed: DroppedSub) =>
  change((v) => {
    const back = putBackSub(v, removed);
    return back ? { ok: true, value: { ...v, ...back } } : { ok: false, reason: "limit" };
  });
