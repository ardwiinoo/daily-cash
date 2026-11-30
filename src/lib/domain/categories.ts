// Kategori kustom (PRD 8.3). Disimpan di vault (terenkripsi).

export const PASTELS = ["mint", "rose", "lavender", "butter", "sky", "peach", "sage", "pink"] as const;
export type PastelName = (typeof PASTELS)[number];
export type CategoryType = "out" | "in";

export type Category = {
  id: string;
  nama: string;
  tipe: CategoryType;
  warna: PastelName;
  ikon: string;
  urutan: number;
  arsip: boolean;
};

/** Set ikon kecil (emoji) untuk pemilih ikon. */
export const ICONS = [
  "🍜", "🚌", "🛍️", "🧾", "🎬", "💊", "📦", "💼", "🎁", "💻", "🎀", "☕",
  "🏠", "⛽", "📱", "🎓", "🐾", "✈️", "💡", "🧴", "🎮", "🏋️", "👶", "💰",
] as const;

export const NAME_MAX = 20;
export const PROTECTED_IDS = ["out-lainnya", "in-lainnya"] as const;

export function defaultCategories(): Category[] {
  const out: Array<[string, string, PastelName, string]> = [
    ["makan", "Makan", "peach", "🍜"],
    ["transport", "Transport", "sky", "🚌"],
    ["belanja", "Belanja", "pink", "🛍️"],
    ["tagihan", "Tagihan", "butter", "🧾"],
    ["hiburan", "Hiburan", "lavender", "🎬"],
    ["kesehatan", "Kesehatan", "sage", "💊"],
    ["lainnya", "Lainnya", "rose", "📦"],
  ];
  const inc: Array<[string, string, PastelName, string]> = [
    ["gaji", "Gaji", "mint", "💼"],
    ["bonus", "Bonus", "butter", "🎁"],
    ["freelance", "Freelance", "sky", "💻"],
    ["hadiah", "Hadiah", "pink", "🎀"],
    ["lainnya", "Lainnya", "sage", "📦"],
  ];
  return [
    ...out.map(([k, nama, warna, ikon], i): Category => ({ id: `out-${k}`, nama, tipe: "out", warna, ikon, urutan: i, arsip: false })),
    ...inc.map(([k, nama, warna, ikon], i): Category => ({ id: `in-${k}`, nama, tipe: "in", warna, ikon, urutan: i, arsip: false })),
  ];
}

export const isProtected = (id: string) => (PROTECTED_IDS as readonly string[]).includes(id);

/** Galat validasi nama (bahasa Indonesia) atau null bila sah. Unik per tipe (tanpa beda huruf besar/kecil). */
export function validateName(list: Category[], tipe: CategoryType, nama: string, exceptId?: string): string | null {
  const n = nama.trim();
  if (!n) return "Nama kategori wajib diisi.";
  if ([...n].length > NAME_MAX) return `Nama maksimal ${NAME_MAX} karakter.`;
  if (/\s{2,}/.test(n)) return "Nama tidak boleh memuat spasi ganda.";
  const dup = list.some((c) => c.tipe === tipe && c.id !== exceptId && c.nama.toLocaleLowerCase("id") === n.toLocaleLowerCase("id"));
  if (dup) return "Sudah ada kategori dengan nama itu.";
  return null;
}

export function validateStyle(warna: string, ikon: string): string | null {
  if (!(PASTELS as readonly string[]).includes(warna)) return "Warna tidak dikenal.";
  if (!(ICONS as readonly string[]).includes(ikon)) return "Ikon tidak dikenal.";
  return null;
}

export function activeCategories(list: Category[], tipe: CategoryType): Category[] {
  return list.filter((c) => c.tipe === tipe && !c.arsip).sort((a, b) => a.urutan - b.urutan);
}

export function categoriesOfType(list: Category[], tipe: CategoryType): Category[] {
  return list.filter((c) => c.tipe === tipe).sort((a, b) => a.urutan - b.urutan);
}

export const categoryById = (list: Category[], id: string) => list.find((c) => c.id === id);

function newId(): string {
  return `c-${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

export function addCategory(list: Category[], input: { nama: string; tipe: CategoryType; warna: PastelName; ikon: string }): Category[] {
  const err = validateName(list, input.tipe, input.nama) ?? validateStyle(input.warna, input.ikon);
  if (err) throw new Error(err);
  const urutan = Math.max(-1, ...list.filter((c) => c.tipe === input.tipe).map((c) => c.urutan)) + 1;
  return [...list, { id: newId(), nama: input.nama.trim(), tipe: input.tipe, warna: input.warna, ikon: input.ikon, urutan, arsip: false }];
}

export function updateCategory(list: Category[], id: string, patch: { nama?: string; warna?: PastelName; ikon?: string }): Category[] {
  const cur = categoryById(list, id);
  if (!cur) return list;
  const nama = patch.nama ?? cur.nama;
  const warna = patch.warna ?? cur.warna;
  const ikon = patch.ikon ?? cur.ikon;
  const err = validateName(list, cur.tipe, nama, id) ?? validateStyle(warna, ikon);
  if (err) throw new Error(err);
  return list.map((c) => (c.id === id ? { ...c, nama: nama.trim(), warna, ikon } : c));
}

/** Tukar urutan dengan tetangga (di antara kategori sejenis). */
export function moveCategory(list: Category[], id: string, dir: -1 | 1): Category[] {
  const cur = categoryById(list, id);
  if (!cur) return list;
  const peers = categoriesOfType(list, cur.tipe);
  const i = peers.findIndex((c) => c.id === id);
  const j = i + dir;
  if (j < 0 || j >= peers.length) return list;
  const order = peers.map((c) => c.id);
  [order[i], order[j]] = [order[j], order[i]];
  return list.map((c) => (c.tipe === cur.tipe ? { ...c, urutan: order.indexOf(c.id) } : c));
}

export function setArchived(list: Category[], id: string, arsip: boolean): Category[] {
  if (isProtected(id) && arsip) throw new Error('Kategori "Lainnya" tidak bisa diarsipkan.');
  return list.map((c) => (c.id === id ? { ...c, arsip } : c));
}

/**
 * Menghapus kategori: "Lainnya" tidak bisa dihapus; yang sudah dipakai = diarsipkan
 * (transaksi lama tetap menampilkan nama dan warnanya); yang belum dipakai dihapus.
 */
export function removeCategory(list: Category[], id: string, inUse: boolean): { list: Category[]; result: "deleted" | "archived" } {
  if (isProtected(id)) throw new Error('Kategori "Lainnya" tidak bisa dihapus.');
  if (inUse) return { list: setArchived(list, id, true), result: "archived" };
  return { list: list.filter((c) => c.id !== id), result: "deleted" };
}
