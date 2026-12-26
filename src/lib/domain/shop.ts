import { type Category, activeFor, nameKey } from "./categories";
import type { EntryView } from "./history";

/** "PT. Toko Uji, Tbk" and "TOKO UJI" are the same shop. */
export const shopKey = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/(^| )(pt|cv|tbk|ud)(?= |$)/g, " ").replace(/ +/g, " ").trim();

/** Words on receipts, and the words by which people tend to name the category they belong to. */
const KNOWN: [shops: string[], names: string[]][] = [
  [["indomaret", "alfamart", "alfamidi", "superindo", "super indo", "hypermart", "transmart", "lotte", "yogya", "ramayana", "matahari", "miniso", "uniqlo", "ikea", "mr diy", "tokopedia", "shopee", "lazada"], ["belanja", "harian", "kebutuhan", "rumah"]],
  [["kfc", "mcdonald", "mcdonalds", "starbucks", "kopi", "janji jiwa", "hokben", "solaria", "pizza hut", "chatime", "mixue", "warteg", "rumah makan", "restoran", "resto", "bakso", "bakery", "cafe"], ["makan", "jajan", "kopi", "kuliner"]],
  [["pertamina", "spbu", "shell", "parkir", "jasa marga", "gojek", "grab", "bluebird", "kereta api"], ["transport", "bensin", "kendaraan", "perjalanan"]],
  [["apotek", "apotik", "kimia farma", "guardian", "watsons", "century", "klinik", "rumah sakit"], ["kesehatan", "obat"]],
  [["pln", "pdam", "telkomsel", "indihome", "biznet"], ["tagihan", "listrik", "internet", "pulsa"]],
  [["cgv", "xxi", "cinepolis", "timezone"], ["hiburan", "nonton"]],
];

const has = (text: string, words: string) => ` ${text} `.includes(` ${words} `);

/** The category this shop had most often (the latest one on a tie), else one that fits a well-known shop, else null. */
export function suggestCategory(shop: string, cats: Category[], entries: EntryView[]): string | null {
  const key = shopKey(shop);
  if (key.length < 3) return null;
  const options = activeFor(cats, "out");
  const seen = new Map<string, { n: number; last: string }>();
  for (const e of entries) {
    const c = e.content;
    if (!c || c.type !== "out" || !options.some((o) => o.id === c.cat)) continue;
    if (!`${shopKey(c.note)} `.startsWith(`${key} `)) continue;
    const s = seen.get(c.cat);
    const at = `${e.occurredOn} ${c.ts}`;
    seen.set(c.cat, { n: (s?.n ?? 0) + 1, last: s && s.last > at ? s.last : at });
  }
  const best = [...seen].sort(([, a], [, b]) => b.n - a.n || (a.last < b.last ? 1 : -1))[0];
  if (best) return best[0];
  const names = KNOWN.find(([shops]) => shops.some((w) => has(key, w)))?.[1] ?? [];
  for (const n of names) {
    const c = options.find((o) => nameKey(o.name).includes(n));
    if (c) return c.id;
  }
  return null;
}
