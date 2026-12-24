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

export type Rect = { x: number; y: number; w: number; h: number };

/** Vertical bars scaled to the largest value; zero values get no height. `gap` is the share of each slot left empty. */
export function barRects(values: number[], width: number, height: number, gap = 0.2): Rect[] {
  const max = Math.max(0, ...values);
  const slot = width / Math.max(1, values.length);
  const w = slot * (1 - gap);
  return values.map((v, i) => {
    const h = max === 0 ? 0 : (v / max) * height;
    return { x: round(i * slot + (slot - w) / 2), y: round(height - h), w: round(w), h: round(h) };
  });
}

/** Two bars (for example income and expense) per slot, scaled to one shared maximum. */
export function groupedRects(pairs: [number, number][], width: number, height: number, gap = 0.3): [Rect, Rect][] {
  const max = Math.max(0, ...pairs.flat());
  const slot = width / Math.max(1, pairs.length);
  const w = (slot * (1 - gap)) / 2;
  return pairs.map(([a, b], i) => {
    const left = i * slot + (slot - w * 2) / 2;
    const mk = (v: number, x: number): Rect => {
      const h = max === 0 ? 0 : (v / max) * height;
      return { x: round(x), y: round(height - h), w: round(w), h: round(h) };
    };
    return [mk(a, left), mk(b, left + w)];
  });
}
