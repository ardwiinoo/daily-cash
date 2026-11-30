#!/usr/bin/env node
// Pemindai token desain (PRD 9.1, gerbang Fase 6): tidak boleh ada nilai warna atau ukuran di luar token.
// Memindai src/**/*.css dan src/**/*.tsx (kecuali tokens.css dan kode hasil generate).
//
// Aturan CSS (di luar tokens.css):
//   - tanpa warna heksa, rgb()/rgba()/hsl()/hsla(), dan nama warna CSS (white, black, red, ...)
//   - tanpa angka berunit px/rem/em/vh/vw/ms/s (gunakan var(--...)); 0 tanpa unit boleh; unitless (opacity, skala) boleh
//   - font-size wajib var(--fs-*)
// Aturan TSX:
//   - tanpa warna heksa/rgb/hsl, tanpa string ukuran berunit ("1.5rem", "12px") dan tanpa angka px di atribut style
//   - baris yang diberi komentar `token-ok` dikecualikan (mis. themeColor metadata yang tidak bisa memakai var())
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n === "generated" || n === "node_modules") continue;
      walk(p);
    } else if (/\.(css|tsx)$/.test(n) && n !== "tokens.css") files.push(p);
  }
})(path.join(root, "src"));

const NAMED = /\b(white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|brown|cyan|magenta|silver|gold|navy|teal|maroon|lime|olive|aqua|fuchsia|transparent_)\b/i;
const COLOR_FN = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/i;
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const UNIT = /(?<![\w.-])(\d*\.?\d+)(px|rem|em|vh|vw|vmin|vmax|ms|s|pt|cm|mm|in)\b/;

const problems = [];
const report = (f, i, msg, line) => problems.push(`${path.relative(root, f)}:${i + 1}  ${msg}  ->  ${line.trim().slice(0, 110)}`);

for (const f of files) {
  const isCss = f.endsWith(".css");
  const original = readFileSync(f, "utf8").split("\n");
  const text = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  text.split("\n").forEach((line, i) => {
    if (/token-ok/.test(original[i] ?? "")) return;
    if (isCss) {
      if (HEX.test(line)) report(f, i, "warna heksa", line);
      if (COLOR_FN.test(line)) report(f, i, "fungsi warna", line);
      if (/:\s*[^;]*\b(white|black|red|green|blue|yellow|orange|purple|gray|grey)\b/i.test(line) && !/var\(/.test(line) && NAMED.test(line)) report(f, i, "nama warna", line);
      const m = UNIT.exec(line.replace(/var\([^)]*\)/g, "").replace(/@media[^{]*/g, "").replace(/url\([^)]*\)/g, ""));
      if (m) report(f, i, `ukuran/durasi literal ${m[0]}`, line);
      if (/font-size\s*:/.test(line) && !/font-size\s*:\s*var\(--fs-\d+\)/.test(line)) report(f, i, "font-size di luar token", line);
    } else {
      if (HEX.test(line) && !/&#|href=|url\(/.test(line)) report(f, i, "warna heksa", line);
      if (COLOR_FN.test(line)) report(f, i, "fungsi warna", line);
      if (/["'`]\s*-?\d*\.?\d+(px|rem|em|vh|vw)\s*["'`]/.test(line)) report(f, i, "string ukuran berunit", line);
      if (/style=\{\{[^}]*\d+px/.test(line) || /\$\{[^}]+\}px/.test(line)) report(f, i, "ukuran px di atribut style", line);
    }
  });
}

if (problems.length) {
  console.error(`Ditemukan ${problems.length} nilai di luar token:`);
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`Pemindaian token bersih (${files.length} berkas CSS/TSX).`);
