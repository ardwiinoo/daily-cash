#!/usr/bin/env node
// Menghitung ulang rasio kontras WCAG 2.x untuk tabel PRD 9.1 dari src/styles/tokens.css.
// Gagal (exit 1) bila ada pasangan di bawah ambang AA:
//   teks  : >= 4.5:1
//   grafis (garis tepi, irisan, batang): >= 3:1
// Juga membandingkan dengan angka yang tertulis di PRD (selisih > 0,1 = peringatan).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(path.join(root, "src/styles/tokens.css"), "utf8");

const token = (name) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  if (!m) throw new Error(`Token --${name} tidak ditemukan di tokens.css`);
  return m[1];
};

export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_MIN = 4.5;
const GRAPHIC_MIN = 3;
const page = token("color-page");

// [nama, textOnFill PRD, borderOnPage PRD]
const pastels = [
  ["mint", 5.3, 6.4],
  ["rose", 4.9, 6.2],
  ["lavender", 6.4, 8.4],
  ["butter", 5.4, 6.0],
  ["sky", 5.4, 6.4],
  ["peach", 5.3, 6.4],
  ["sage", 5.5, 6.6],
  ["pink", 5.3, 6.6],
];

const rows = [];
const add = (label, fg, bg, min, prd) => {
  const r = ratio(fg, bg);
  rows.push({ label, fg, bg, r, min, prd, ok: r >= min, drift: prd != null && Math.abs(r - prd) > 0.1 });
};

for (const [name, prdText, prdLine] of pastels) {
  const fill = token(`pastel-${name}-fill`);
  const ink = token(`pastel-${name}-ink`);
  add(`${name}: teks pada isi`, ink, fill, TEXT_MIN, prdText);
  add(`${name}: garis pada latar`, ink, page, GRAPHIC_MIN, prdLine);
  add(`${name}: teks pada permukaan putih`, ink, token("color-surface"), TEXT_MIN, null);
}
add("teks utama pada latar", token("color-text"), page, TEXT_MIN, 14.3);
add("teks sekunder pada latar", token("color-text-muted"), page, TEXT_MIN, 5.3);
add("teks sekunder pada permukaan", token("color-text-muted"), token("color-surface"), TEXT_MIN, null);
add("tombol utama (putih pada lavender gelap)", token("color-on-primary"), token("color-primary"), TEXT_MIN, 8.9);

// Peringatan PRD: isi pastel tidak boleh jadi satu-satunya pembeda; hitung untuk dicatat.
const fillVsPage = pastels.map(([n]) => ({ n, r: ratio(token(`pastel-${n}-fill`), page) }));

let failed = false;
console.log("Kontras WCAG (dihitung ulang dari tokens.css)\n");
for (const x of rows) {
  const flag = x.ok ? "OK  " : "GAGAL";
  const prd = x.prd != null ? ` (PRD ${x.prd}:1${x.drift ? ", BEDA" : ""})` : "";
  console.log(`${flag} ${x.r.toFixed(2).padStart(5)}:1 >= ${x.min}  ${x.label}${prd}`);
  if (!x.ok) failed = true;
}
console.log(
  "\nIsi pastel pada latar (hanya informasi; wajib diberi garis tepi, PRD 9.1): " +
    fillVsPage.map((f) => `${f.n} ${f.r.toFixed(2)}`).join(", "),
);
const drifts = rows.filter((x) => x.drift);
if (drifts.length) {
  console.log(`\nPeringatan: ${drifts.length} angka di tabel PRD berbeda >0,1 dari hasil hitung:`);
  for (const d of drifts) console.log(`  - ${d.label}: PRD ${d.prd}, hitung ${d.r.toFixed(2)}`);
}
if (failed) {
  console.error("\nGAGAL: ada pasangan warna di bawah AA.");
  process.exit(1);
}
console.log("\nSemua pasangan lulus AA.");
