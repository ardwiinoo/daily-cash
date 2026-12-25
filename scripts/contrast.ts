import { readFileSync } from "node:fs";

export type Pair = { fg: string; bg: string; min: number };
export type Failure = Pair & { ratio: number };

export function parseTokens(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2].toLowerCase();
  return out;
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PALETTE = ["mint", "mawar", "lavender", "mentega", "langit", "persik", "sage", "muda"];

/** Text pairs need 4.5:1; graphical lines (chip/chart borders) need 3:1. */
export function pairs(): Pair[] {
  const p: Pair[] = [
    { fg: "color-text", bg: "color-bg", min: 4.5 },
    { fg: "color-text", bg: "color-surface", min: 4.5 },
    { fg: "color-text-secondary", bg: "color-bg", min: 4.5 },
    { fg: "color-text-secondary", bg: "color-surface", min: 4.5 },
    { fg: "color-on-primary", bg: "color-primary", min: 4.5 },
    { fg: "color-primary", bg: "color-bg", min: 4.5 },
    { fg: "color-primary", bg: "color-accent", min: 4.5 },
    { fg: "color-text", bg: "color-neutral", min: 4.5 },
    { fg: "color-text-secondary", bg: "color-neutral", min: 4.5 },
    { fg: "color-focus", bg: "color-bg", min: 3 },
  ];
  for (const n of PALETTE) {
    p.push({ fg: "color-surface", bg: `${n}-ink`, min: 4.5 }); // selected chip
    p.push({ fg: `${n}-ink`, bg: `${n}-fill`, min: 4.5 }); // chip text
    p.push({ fg: `${n}-ink`, bg: "color-bg", min: 4.5 }); // text on page
    p.push({ fg: `${n}-ink`, bg: "color-bg", min: 3 }); // 1.5px border/line on page
  }
  return p;
}

export function check(css: string): Failure[] {
  const t = parseTokens(css);
  const fails: Failure[] = [];
  for (const pr of pairs()) {
    const fg = t[pr.fg], bg = t[pr.bg];
    if (!fg || !bg) {
      fails.push({ ...pr, ratio: 0 });
      continue;
    }
    const r = ratio(fg, bg);
    if (r < pr.min) fails.push({ ...pr, ratio: r });
  }
  return fails;
}

if (process.argv[1]?.endsWith("contrast.ts")) {
  const css = readFileSync("src/styles/tokens.css", "utf8");
  const t = parseTokens(css);
  for (const pr of pairs()) if (t[pr.fg] && t[pr.bg]) console.log(`${pr.fg} on ${pr.bg}: ${ratio(t[pr.fg], t[pr.bg]).toFixed(2)} (min ${pr.min})`);
  const fails = check(css);
  for (const f of fails) console.error(`FAIL ${f.fg} on ${f.bg}: ${f.ratio.toFixed(2)} < ${f.min}`);
  if (fails.length) process.exit(1);
  console.log("contrast ok");
}
