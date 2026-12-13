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

export function activeCategories(list: Category[], tipe: CategoryType): Category[] {
  return list.filter((c) => c.tipe === tipe && !c.arsip).sort((a, b) => a.urutan - b.urutan);
}

export const categoryById = (list: Category[], id: string) => list.find((c) => c.id === id);
