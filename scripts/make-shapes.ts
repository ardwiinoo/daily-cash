import { readFileSync, writeFileSync } from "node:fs";
import { ICONS } from "../src/lib/icons/list";

// Writes src/lib/icons/shapes.ts: one path per icon of our list, taken from the pinned lucide-static package.
// Run it after changing the list. The app itself never needs the package.
type Attrs = Record<string, string>;
const n = (v: string | undefined, d = 0) => (v === undefined ? d : Number(v));

function toPath(tag: string, a: Attrs): string {
  if (tag === "path") return a.d;
  if (tag === "line") return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
  if (tag === "polyline" || tag === "polygon") return `M${a.points.trim().split(/[\s,]+/).join(" ")}${tag === "polygon" ? "z" : ""}`;
  if (tag === "circle" || tag === "ellipse") {
    const rx = n(a.r ?? a.rx), ry = n(a.r ?? a.ry), x = n(a.cx), y = n(a.cy);
    return `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
  }
  if (tag === "rect") {
    const x = n(a.x), y = n(a.y), w = n(a.width), h = n(a.height), r = n(a.rx ?? a.ry);
    if (!r) return `M${x} ${y}h${w}v${h}h${-w}z`;
    const c = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
    return `M${x + r} ${y}h${w - 2 * r}${c(r, r)}v${h - 2 * r}${c(-r, r)}h${-(w - 2 * r)}${c(-r, -r)}v${-(h - 2 * r)}${c(r, -r)}z`;
  }
  throw new Error(`unknown element ${tag}`);
}

const shapes = ICONS.map(({ key }) => {
  const svg = readFileSync(`node_modules/lucide-static/icons/${key}.svg`, "utf8");
  const inner = svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.indexOf("</svg>"));
  const parts = [...inner.matchAll(/<(\w+)\s([^>]*?)\/>/g)].map(([, tag, rest]) => toPath(tag, Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))));
  if (parts.length === 0) throw new Error(`nothing in ${key}`);
  // Each part starts from an absolute place, so parts can follow each other in one path. A leading "m" cannot simply
  // become "M": the numbers after its first pair are lines relative to it.
  return `  ${JSON.stringify(key)}: ${JSON.stringify(parts.map((p) => p.replace(/^m/, "M0 0m")).join(""))},`;
});

writeFileSync(
  "src/lib/icons/shapes.ts",
  `// Written by scripts/make-shapes.ts from lucide-static. Do not edit by hand.
// Lucide, ISC License. Copyright (c) 2026 Lucide Icons and Contributors. Some icons are derived from Feather,
// MIT License, Copyright (c) 2013-2023 Cole Bemis. Full texts: src/lib/icons/LICENSE.
export const SHAPES: Record<string, string> = {
${shapes.join("\n")}
};
`,
);
console.log(`${ICONS.length} shapes written`);
