import { isValidDate } from "./dates";
import { cleanSubs, type Subscription } from "./subscriptions";
import { PASTELS, defaultCategories, isProtected, type Category, type CategoryType } from "./categories";

// Isi vault (pengaturan terenkripsi, PRD 7.2): nama, kategori, preferensi tampilan.
// Target bulanan menyusul di Fase 4.

export const NAME_MAX_LEN = 40;

export type VaultData = {
  v: 1;
  name: string;
  categories: Category[];
  /** target pengeluaran bulanan (rupiah, bilangan bulat); 0 = tidak ada target. Berlaku sampai diubah. */
  target: number;
  /** target opsional per kategori pengeluaran (id kategori -> rupiah) */
  catTargets: Record<string, number>;
  /** peringatan yang sudah ditampilkan: bulan -> kunci (sekali per ambang per bulan) */
  alerts: Record<string, string[]>;
  /** langganan (tagihan berulang); tagihan jatuh tempo otomatis menjadi pengeluaran */
  subs: Subscription[];
  prefs: {
    /** saldo disembunyikan (bawaan: tersembunyi) */
    hideBalance: boolean;
    lastType: CategoryType;
    lastCat: { out?: string; in?: string };
  };
};

export function defaultVault(): VaultData {
  return { v: 1, name: "", categories: defaultCategories(), target: 0, catTargets: {}, alerts: {}, subs: [], prefs: { hideBalance: true, lastType: "out", lastCat: {} } };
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
    // ikon hanya teks pendek (daftar pilihan lengkap ada di form kategori yang dimuat malas; di sini cukup aman)
    ikon: typeof o.ikon === "string" && o.ikon.length <= 8 && /^[^\x00-\x7F]/.test(o.ikon) ? o.ikon : "📦",
    urutan: Number.isFinite(o.urutan) ? (o.urutan as number) : i,
    arsip: o.arsip === true,
  };
}

const MAX_TARGET = 9_999_999_999;
function cleanAmount(v: unknown): number {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? Math.min(v, MAX_TARGET) : 0;
}
function cleanTargets(v: unknown, cats: Category[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (v && typeof v === "object") {
    for (const [id, amt] of Object.entries(v as Record<string, unknown>)) {
      const n = cleanAmount(amt);
      if (n > 0 && cats.some((c) => c.id === id && c.tipe === "out")) out[id] = n;
    }
  }
  return out;
}
function cleanAlerts(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (v && typeof v === "object") {
    for (const [m, keys] of Object.entries(v as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}$/.test(m) && Array.isArray(keys)) out[m] = keys.filter((k): k is string => typeof k === "string").slice(0, 60);
    }
  }
  return out;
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
    target: cleanAmount(o.target),
    catTargets: cleanTargets(o.catTargets, cats),
    alerts: cleanAlerts(o.alerts),
    subs: cleanSubs(o.subs, isValidDate),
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
