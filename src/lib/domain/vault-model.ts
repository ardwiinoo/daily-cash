import { cleanAlerts, cleanTargets, type Alerts } from "./budget";
import { defaultCategories, type Category } from "./categories";
import { cleanSkips, cleanSubs, type Subscription } from "./subscriptions";

/** Vault content (v:1). Unknown fields are kept untouched on every write so changes and old clients never drop each other's data. */
export type VaultContent = {
  v: 1;
  name: string;
  categories: Category[];
  subs: Subscription[];
  skips: Record<string, true>;
  prefs: Record<string, unknown>;
  target: number;
  catTargets: Record<string, number>;
  alerts: Alerts;
  [extra: string]: unknown;
};

export function defaultVault(makeId?: () => string): VaultContent {
  return { v: 1, name: "", categories: defaultCategories(makeId), subs: [], skips: {}, prefs: {}, target: 0, catTargets: {}, alerts: {} };
}

/** Shape check after decryption; null means "unreadable, do not overwrite". */
export function parseVault(value: unknown): VaultContent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (o.v !== 1 || typeof o.name !== "string" || !Array.isArray(o.categories)) return null;
  for (const c of o.categories) {
    if (typeof c !== "object" || c === null) return null;
    const x = c as Record<string, unknown>;
    if (typeof x.id !== "string" || typeof x.name !== "string" || typeof x.archived !== "boolean" || typeof x.order !== "number") return null;
    if (x.type !== "out" && x.type !== "in" && x.type !== "both") return null;
  }
  return {
    ...o,
    v: 1,
    name: o.name,
    categories: o.categories as Category[],
    subs: cleanSubs(o.subs),
    skips: cleanSkips(o.skips),
    ...cleanTargets(o.target, o.catTargets),
    alerts: cleanAlerts(o.alerts),
    prefs: typeof o.prefs === "object" && o.prefs !== null ? (o.prefs as Record<string, unknown>) : {},
  };
}
