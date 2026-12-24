import { cleanAlerts, checkAfterSave, figures, warningText, type Alerts, type Targets } from "@/lib/domain/budget";
import { categoryName } from "@/lib/domain/categories";
import { addDays, monthRange } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import type { QueueOp } from "@/lib/domain/queue";
import { shiftMonth } from "@/lib/domain/summary";
import type { VaultContent } from "@/lib/domain/vault-model";
import type { Ctx } from "./ctx";
import { fetchRange, loadAll, mergePending, openAll } from "./entries";
import type { Mutation } from "./vault";

type Change = (fn: (v: VaultContent) => { ok: true; value: VaultContent } | { ok: false; reason: string }) => Promise<Mutation>;

export type Loaded = { ok: true; entries: EntryView[]; offline: boolean } | { ok: false };

/** Entries of a date range, with the offline queue applied. `offline` means the server was unreachable. */
export async function loadRange(ctx: Ctx, queue: QueueOp[], from: string, to: string): Promise<Loaded> {
  const f = await fetchRange(ctx, from, to);
  if (!f.ok && f.reason !== "network") return { ok: false };
  const server = f.ok ? await openAll(ctx, f.items) : [];
  const entries = await mergePending(ctx, server, queue, (d) => d >= from && d <= to);
  return { ok: true, entries, offline: !f.ok };
}

/** The six months ending at `endMonth` (the first day of the oldest to the last day of the newest). */
export const sixMonthRange = (endMonth: string) => ({ from: `${shiftMonth(endMonth, -5)}-01`, to: monthRange(`${endMonth}-01`).to });

/** Every entry of the account, for the all-time balance. */
export async function loadEverything(ctx: Ctx, queue: QueueOp[], onPage?: (n: number) => void): Promise<Loaded> {
  const r = await loadAll(ctx, queue, onPage);
  return r.ok ? { ok: true, entries: r.entries, offline: false } : { ok: false };
}

/** Charges that have a real record: entries whose content carries a subscription reference, by id. */
export function paidFrom(entries: EntryView[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of entries) if (e.content?.sub && e.content.type === "out") m.set(e.id, e.content.amt);
  return m;
}

export const saveTargets = (change: Change, t: Targets) =>
  change((v) => {
    const catTargets: Record<string, number> = {};
    for (const [id, amt] of Object.entries(t.catTargets)) if (amt > 0) catTargets[id] = amt;
    return { ok: true, value: { ...v, target: t.target > 0 ? t.target : 0, catTargets } };
  });

/** Remembers which warnings were shown, so another device does not repeat them. Old keys are pruned. */
export const recordAlerts = (change: Change, keys: string[], today: string) =>
  change((v) => {
    const alerts: Alerts = cleanAlerts(v.alerts, today);
    for (const k of keys) alerts[k] = true;
    return { ok: true, value: { ...v, alerts } };
  });

/**
 * After an expense dated in the current month was saved: the toast text to show (or null) and the alert keys to record.
 * Returns null when the server cannot be reached, because the used amount would be incomplete.
 */
export async function checkAfterSaving(ctx: Ctx, queue: QueueOp[], vault: VaultContent, today: string): Promise<{ message: string | null; record: string[] } | null> {
  const month = today.slice(0, 7);
  const from = monthRange(addDays(today, -90)).from;
  const r = await loadRange(ctx, queue, from, today);
  if (!r.ok || r.offline) return null;
  const f = figures({ entries: r.entries, subs: vault.subs, skips: vault.skips, paid: paidFrom(r.entries), target: vault.target, month, today });
  const usedByScope: Record<string, number> = { all: f.used };
  for (const e of r.entries) if (e.content?.type === "out" && e.occurredOn.startsWith(month)) usedByScope[e.content.cat] = (usedByScope[e.content.cat] ?? 0) + e.content.amt;
  const c = checkAfterSave({ month, targets: { target: vault.target, catTargets: vault.catTargets }, usedByScope, alerts: vault.alerts, projection: f.projection });
  if (!c.toast) return { message: null, record: [] };
  const scope = c.toast === "projection" ? "" : c.toast.scope;
  return { message: warningText(c.toast, scope && scope !== "all" ? categoryName(vault.categories, scope) : undefined), record: c.record };
}
