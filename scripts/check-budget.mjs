#!/usr/bin/env node
// Anggaran bobot JS untuk chart (PRD 8.5: <= 30 KB gzip). Mengukur chunk halaman Ringkasan (memuat semua chart
// buatan sendiri plus logika halaman), jadi ini batas atas yang konservatif. Jalankan setelah `npm run build`.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const LIMIT_KB = 30;
const dir = ".next/static/chunks/app/(app)/ringkasan";
if (!existsSync(dir)) {
  console.error(`Tidak ada ${dir}. Jalankan npm run build dulu.`);
  process.exit(2);
}
let bad = false;
for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
  const kb = gzipSync(readFileSync(path.join(dir, f))).length / 1024;
  console.log(`${kb.toFixed(1)} KB gzip  ${f}  (batas ${LIMIT_KB} KB)`);
  if (kb > LIMIT_KB) bad = true;
}
if (bad) {
  console.error("GAGAL: bobot JS chart melebihi anggaran.");
  process.exit(1);
}
console.log("Anggaran bobot chart lulus.");
