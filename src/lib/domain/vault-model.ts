import { defaultCategories, type Category } from "./categories";

/** Vault content (v:1). Unknown fields are kept untouched on every write so changes and old clients never drop each other's data. */
export type VaultContent = {
  v: 1;
  name: string;
  categories: Category[];
  subs: unknown[];
  skips: Record<string, true>;
  prefs: Record<string, unknown>;
  [extra: string]: unknown;
};

export function defaultVault(makeId?: () => string): VaultContent {
  return { v: 1, name: "", categories: defaultCategories(makeId), subs: [], skips: {}, prefs: {} };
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
    subs: Array.isArray(o.subs) ? o.subs : [],
    skips: typeof o.skips === "object" && o.skips !== null ? (o.skips as Record<string, true>) : {},
    prefs: typeof o.prefs === "object" && o.prefs !== null ? (o.prefs as Record<string, unknown>) : {},
  };
}
