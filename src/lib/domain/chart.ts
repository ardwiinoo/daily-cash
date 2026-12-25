/** Chart geometry only. All numbers are in SVG user units; CSS decides colors and line widths. */
export type Arc = { path: string; start: number; end: number };

const TAU = Math.PI * 2;
const pt = (cx: number, cy: number, r: number, a: number) => `${round(cx + r * Math.sin(a))} ${round(cy - r * Math.cos(a))}`;
const round = (n: number) => Math.round(n * 100) / 100;

/** Donut slices starting at the top, clockwise. A single full slice becomes two half arcs. */
export function donutArcs(values: number[], cx: number, cy: number, outer: number, inner: number): Arc[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  let at = 0;
  const out: Arc[] = [];
  for (const v of values) {
    if (v <= 0) {
      out.push({ path: "", start: at, end: at });
      continue;
    }
    const start = at;
    const end = at + (v / total) * TAU;
    at = end;
    if (end - start >= TAU - 1e-9) {
      out.push({
        path: `M ${pt(cx, cy, outer, 0)} A ${outer} ${outer} 0 1 1 ${pt(cx, cy, outer, Math.PI)} A ${outer} ${outer} 0 1 1 ${pt(cx, cy, outer, 0)} Z M ${pt(cx, cy, inner, 0)} A ${inner} ${inner} 0 1 0 ${pt(cx, cy, inner, Math.PI)} A ${inner} ${inner} 0 1 0 ${pt(cx, cy, inner, 0)} Z`,
        start,
        end: TAU,
      });
      continue;
    }
    const large = end - start > Math.PI ? 1 : 0;
    out.push({
      path: `M ${pt(cx, cy, outer, start)} A ${outer} ${outer} 0 ${large} 1 ${pt(cx, cy, outer, end)} L ${pt(cx, cy, inner, end)} A ${inner} ${inner} 0 ${large} 0 ${pt(cx, cy, inner, start)} Z`,
      start,
      end,
    });
  }
  return out;
}

/** The share of the plot a bar fills. The largest leaves a little air above it; a small amount stays visible (2 of 128 units). */
const HEADROOM = 0.96;
const MIN_SHARE = 0.02;
export function barShare(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(MIN_SHARE, (value / max) * HEADROOM);
}

/** Which of `count` equal places lies under a position measured from the left edge. */
export const slotAt = (x: number, width: number, count: number): number => Math.max(0, Math.min(count - 1, Math.floor((x / width) * count)));

/** Days that get a label: 1, 8, 15, 22, and the last. */
export const dayTicks = (days: number): number[] => [1, 8, 15, 22, days];

export const TONE_COUNT = 6;
export const TONE_COMBINED = 6;
export const TONE_NONE = 7;

/**
 * The color of each slice. It follows the category's place in the person's list, not its rank, so it stays the same
 * from month to month. When two categories of one ring want the same color, the later one takes the next free one.
 */
export function sliceTones(slices: { id: string | null; combined?: boolean }[], order: string[]): number[] {
  const place = (id: string) => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
  const tones: number[] = slices.map((s) => (s.combined ? TONE_COMBINED : TONE_NONE));
  const used = new Set<number>();
  slices
    .map((s, i) => ({ id: s.id, i }))
    .filter((s): s is { id: string; i: number } => s.id !== null)
    .sort((a, b) => place(a.id) - place(b.id))
    .forEach(({ id, i }) => {
      let tone = place(id) % TONE_COUNT;
      for (let n = 0; used.has(tone) && n < TONE_COUNT; n++) tone = (tone + 1) % TONE_COUNT;
      used.add(tone);
      tones[i] = tone;
    });
  return tones;
}
