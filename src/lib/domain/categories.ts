/** Pure category operations on the list stored in the vault. Entries point at `id`, never at the name. */
export type CategoryType = "out" | "in" | "both";
export type Category = { id: string; name: string; type: CategoryType; archived: boolean; order: number; icon?: string; color?: string };
export type Result<T> = { ok: true; value: T } | { ok: false; reason: "empty" | "too_long" | "duplicate" | "limit" | "not_found" | "last_active" };

export const MAX_CATEGORIES = 30;
export const MAX_NAME = 20;

const DEFAULT_OUT = ["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya"];
const DEFAULT_IN = ["Gaji", "Lainnya masuk"];

/** Ids are 8 base36 characters from the device's random source. */
export function newCategoryId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return Array.from(random(8), (b) => (b % 36).toString(36)).join("");
}

export function defaultCategories(makeId: () => string = newCategoryId): Category[] {
  const seen = new Set<string>();
  const id = () => {
    let v = makeId();
    while (seen.has(v)) v = makeId();
    seen.add(v);
    return v;
  };
  return [
    ...DEFAULT_OUT.map((name) => ({ name, type: "out" as const })),
    ...DEFAULT_IN.map((name) => ({ name, type: "in" as const })),
  ].map((c, order) => ({ id: id(), name: c.name, type: c.type, archived: false, order }));
}

export const nameKey = (s: string) => s.trim().toLocaleLowerCase("id-ID");
const overlaps = (a: CategoryType, b: CategoryType) => a === b || a === "both" || b === "both";
const fits = (c: Category, t: "out" | "in") => c.type === t || c.type === "both";

export const sorted = (list: Category[]) => [...list].sort((a, b) => a.order - b.order);

/** Active categories offered for a new entry of this type, in order. */
export const activeFor = (list: Category[], t: "out" | "in") => sorted(list).filter((c) => !c.archived && fits(c, t));

function checkName(list: Category[], name: string, type: CategoryType, exceptId?: string): "empty" | "too_long" | "duplicate" | null {
  const n = name.trim();
  if (!n) return "empty";
  if ([...n].length > MAX_NAME) return "too_long";
  const clash = list.some((c) => c.id !== exceptId && !c.archived && overlaps(c.type, type) && nameKey(c.name) === nameKey(n));
  return clash ? "duplicate" : null;
}

export function addCategory(list: Category[], input: { name: string; type: CategoryType; icon?: string; color?: string }, id: string): Result<Category[]> {
  if (list.length >= MAX_CATEGORIES) return { ok: false, reason: "limit" };
  const bad = checkName(list, input.name, input.type);
  if (bad) return { ok: false, reason: bad };
  const order = list.reduce((m, c) => Math.max(m, c.order), -1) + 1;
  return { ok: true, value: [...list, { id, name: input.name.trim(), type: input.type, archived: false, order, ...(input.icon ? { icon: input.icon } : {}), ...(input.color ? { color: input.color } : {}) }] };
}

export function renameCategory(list: Category[], id: string, name: string): Result<Category[]> {
  const c = list.find((x) => x.id === id);
  if (!c) return { ok: false, reason: "not_found" };
  const bad = checkName(list, name, c.type, id);
  if (bad) return { ok: false, reason: bad };
  return { ok: true, value: list.map((x) => (x.id === id ? { ...x, name: name.trim() } : x)) };
}

export function archiveCategory(list: Category[], id: string): Result<Category[]> {
  const c = list.find((x) => x.id === id);
  if (!c) return { ok: false, reason: "not_found" };
  for (const t of ["out", "in"] as const) {
    if (!fits(c, t)) continue;
    if (activeFor(list, t).filter((x) => x.id !== id).length === 0) return { ok: false, reason: "last_active" };
  }
  return { ok: true, value: list.map((x) => (x.id === id ? { ...x, archived: true } : x)) };
}

export function restoreCategory(list: Category[], id: string): Result<Category[]> {
  const c = list.find((x) => x.id === id);
  if (!c) return { ok: false, reason: "not_found" };
  // Restoring must not create a duplicate active name.
  const bad = checkName(list.map((x) => (x.id === id ? { ...x, archived: true } : x)), c.name, c.type, id);
  if (bad === "duplicate") return { ok: false, reason: "duplicate" };
  return { ok: true, value: list.map((x) => (x.id === id ? { ...x, archived: false } : x)) };
}

/** New name, icon, and color in one step. A look that was not touched stays exactly as it is stored. */
export function editCategory(list: Category[], id: string, next: { name: string; icon?: string; color?: string }): Result<Category[]> {
  const r = renameCategory(list, id, next.name);
  if (!r.ok) return r;
  const look = { ...(next.icon ? { icon: next.icon } : {}), ...(next.color ? { color: next.color } : {}) };
  return { ok: true, value: r.value.map((x) => (x.id === id ? { ...x, ...look } : x)) };
}

/** Puts a category before another one of its type, or at the end (`null`, or when the other one is gone). */
export function placeCategory(list: Category[], id: string, beforeId: string | null): Result<Category[]> {
  const c = list.find((x) => x.id === id);
  if (!c) return { ok: false, reason: "not_found" };
  const peers = sorted(list).filter((x) => !x.archived && x.type === c.type);
  const rest = peers.filter((x) => x.id !== id);
  const at = rest.findIndex((x) => x.id === beforeId);
  rest.splice(at < 0 ? rest.length : at, 0, c);
  // The group keeps its own set of order values, so other types and archived ones stay where they are.
  const order = new Map(rest.map((x, i) => [x.id, peers[i].order]));
  return { ok: true, value: list.map((x) => (order.has(x.id) && order.get(x.id) !== x.order ? { ...x, order: order.get(x.id)! } : x)) };
}

/** Swap the order value with the neighbouring active category of the same type. */
export function moveCategory(list: Category[], id: string, dir: "up" | "down"): Result<Category[]> {
  const c = list.find((x) => x.id === id);
  if (!c) return { ok: false, reason: "not_found" };
  const peers = sorted(list).filter((x) => !x.archived && x.type === c.type);
  const i = peers.findIndex((x) => x.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= peers.length) return { ok: true, value: list };
  const other = peers[j];
  return { ok: true, value: list.map((x) => (x.id === c.id ? { ...x, order: other.order } : x.id === other.id ? { ...x, order: c.order } : x)) };
}

export const categoryName = (list: Category[], id: string): string => list.find((c) => c.id === id)?.name ?? "Tanpa kategori";

/** Gentle Indonesian text for a refused operation. */
export function reasonText(reason: Exclude<Result<unknown>, { ok: true }>["reason"]): string {
  switch (reason) {
    case "empty":
      return "Namanya belum diisi.";
    case "too_long":
      return `Nama paling panjang ${MAX_NAME} huruf.`;
    case "duplicate":
      return "Nama itu sudah ada.";
    case "limit":
      return `Kategori sudah mencapai batas ${MAX_CATEGORIES}. Arsipkan yang tidak dipakai dulu.`;
    case "last_active":
      return "Harus ada setidaknya satu kategori aktif untuk jenis ini.";
    default:
      return "Kategori tidak ditemukan.";
  }
}
