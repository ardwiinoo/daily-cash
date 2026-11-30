import { PASTELS, defaultCategories, isProtected, type Category, type CategoryType, ICONS } from "./categories";

// Isi vault (pengaturan terenkripsi, PRD 7.2): nama, kategori, preferensi tampilan.
// Target bulanan menyusul di Fase 4.

export const NAME_MAX_LEN = 40;

export type VaultData = {
  v: 1;
  name: string;
  categories: Category[];
  prefs: {
    /** saldo disembunyikan (bawaan: tersembunyi) */
    hideBalance: boolean;
    lastType: CategoryType;
    lastCat: { out?: string; in?: string };
  };
};

export function defaultVault(): VaultData {
  return { v: 1, name: "", categories: defaultCategories(), prefs: { hideBalance: true, lastType: "out", lastCat: {} } };
}

function cleanCategory(c: unknown, i: number): Category | null {
  const o = c as Record<string, unknown>;
  if (!o || typeof o !== "object" || typeof o.id !== "string" || typeof o.nama !== "string") return null;
  if (o.tipe !== "out" && o.tipe !== "in") return null;
  return {
    id: o.id.slice(0, 40),
    nama: o.nama.slice(0, 20),
    tipe: o.tipe,
    warna: (PASTELS as readonly string[]).includes(o.warna as string) ? (o.warna as Category["warna"]) : "lavender",
    ikon: (ICONS as readonly string[]).includes(o.ikon as string) ? (o.ikon as string) : "📦",
    urutan: Number.isFinite(o.urutan) ? (o.urutan as number) : i,
    arsip: o.arsip === true,
  };
}

/** Terima isi vault apa adanya dari hasil dekripsi dan lengkapi yang kurang. Tidak melempar. */
export function normalizeVault(raw: unknown): VaultData {
  const base = defaultVault();
  const o = (raw ?? {}) as Record<string, unknown>;
  const cats = Array.isArray(o.categories) ? o.categories.map(cleanCategory).filter((c): c is Category => c !== null) : base.categories;
  // "Lainnya" selalu ada
  for (const d of base.categories.filter((c) => isProtected(c.id))) {
    if (!cats.some((c) => c.id === d.id)) cats.push({ ...d, urutan: Math.max(-1, ...cats.filter((c) => c.tipe === d.tipe).map((c) => c.urutan)) + 1 });
  }
  const p = (o.prefs ?? {}) as Record<string, unknown>;
  const lc = (p.lastCat ?? {}) as Record<string, unknown>;
  return {
    v: 1,
    name: typeof o.name === "string" ? o.name.trim().slice(0, NAME_MAX_LEN) : "",
    categories: cats,
    prefs: {
      hideBalance: typeof p.hideBalance === "boolean" ? p.hideBalance : true,
      lastType: p.lastType === "in" ? "in" : "out",
      lastCat: {
        out: typeof lc.out === "string" ? lc.out : undefined,
        in: typeof lc.in === "string" ? lc.in : undefined,
      },
    },
  };
}
