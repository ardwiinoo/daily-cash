import type { Category } from "./categories";

/** The colors a category can have, in the order used for defaults. The names are stored in people's vaults. */
export const COLORS = ["mint", "lavender", "mentega", "langit", "persik", "muda", "sage", "mawar"] as const;
export type Tone = (typeof COLORS)[number];
export const COLOR_NAMES: Record<Tone, string> = { mint: "Mint", lavender: "Lavender", mentega: "Mentega", langit: "Langit", persik: "Persik", muda: "Merah muda", sage: "Sage", mawar: "Mawar" };

const isTone = (v: unknown): v is Tone => (COLORS as readonly unknown[]).includes(v);

/** The chosen color, or one that follows the category's place in the stored list. Sorting does not change that place. */
export function toneFor(cats: Category[], id: string): Tone {
  const i = cats.findIndex((c) => c.id === id);
  const own = cats[i]?.color;
  return isTone(own) ? own : COLORS[Math.max(0, i) % COLORS.length];
}

/** "rest" is the combined slice, "none" stands for entries without a known category. */
export type SliceTone = Tone | "rest" | "none";

/**
 * The color of each slice of one ring. A chosen color always wins, also when two categories share it. A default
 * color that is already used in this ring gives way to the next free one, for the later category in the list.
 */
export function sliceTones(slices: { id: string | null; combined?: boolean }[], cats: Category[]): SliceTone[] {
  const at = (id: string) => cats.findIndex((c) => c.id === id);
  const out: SliceTone[] = slices.map((s) => (s.combined ? "rest" : "none"));
  const known = slices.map((s, i) => ({ i, at: s.id === null ? -1 : at(s.id) })).filter((s) => s.at >= 0);
  const chosen = known.filter((s) => isTone(cats[s.at].color));
  const used = new Set<Tone>();
  for (const s of chosen) used.add((out[s.i] = cats[s.at].color as Tone));
  for (const s of known.filter((k) => !chosen.includes(k)).sort((a, b) => a.at - b.at)) {
    let t = s.at % COLORS.length;
    for (let n = 0; used.has(COLORS[t]) && n < COLORS.length; n++) t = (t + 1) % COLORS.length;
    used.add((out[s.i] = COLORS[t]));
  }
  return out;
}
