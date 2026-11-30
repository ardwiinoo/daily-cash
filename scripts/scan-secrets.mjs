#!/usr/bin/env node
// Pemindai rahasia sederhana tanpa dependensi. Memindai berkas yang dilacak git
// (dan yang belum dilacak tapi tidak diabaikan). Gagal (exit 1) bila menemukan pola.
// Pemakaian: node scripts/scan-secrets.mjs [--history]
//   --history  : pindai juga seluruh riwayat commit (git log -p).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PLACEHOLDER_PW = /^(password|passwd|pass|pw|secret|changeme|user|username|xxx+|\*+|\.\.\.|your[-_a-z]*|<[^>]+>|\$\{?[A-Za-z_]+\}?|[a-z_]*_?(pw|password)|app_test_pw|mig_test_pw|app_smoke_pw|mig_smoke_pw|smoke_pg_pw|devonly)$/i;

const rules = [
  { name: "blok kunci privat", re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { name: "token GitHub", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: "token GitHub (fine-grained)", re: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { name: "kunci akses AWS", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "kunci API Google", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "token Slack", re: /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { name: "kunci VAPID privat (base64url 43 karakter di kolom VAPID_PRIVATE_KEY)", re: /VAPID_PRIVATE_KEY\s*[:=]\s*["']?[A-Za-z0-9_-]{40,}/ },
  {
    name: "URL basis data dengan kata sandi",
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/([^\s:/@'"`]+):([^\s@'"`]+)@[^\s'"`]+/,
    allow: (m) => m[1] === "identifier" || PLACEHOLDER_PW.test(m[2]) || /^(localhost|127\.0\.0\.1|\$|\{|<)/.test(m[0].split("@")[1] ?? ""),
  },
];

function scanText(label, text, hits) {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (line.length > 5000) return; // berkas hasil minifikasi
    for (const r of rules) {
      const m = line.match(r.re);
      if (m && !(r.allow && r.allow(m))) hits.push(`${label}:${i + 1}  ${r.name}`);
    }
  });
}

const hits = [];
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 })
  .split("\0")
  .filter(Boolean);

for (const f of files) {
  if (/\.(png|jpe?g|gif|ico|woff2?|lock|svg)$/i.test(f) || f === "package-lock.json") continue;
  let text;
  try {
    text = readFileSync(f, "utf8");
  } catch {
    continue;
  }
  if (text.includes("\0")) continue;
  scanText(f, text, hits);
  if (/(^|\/)\.env($|\.(?!example$))/.test(f)) hits.push(`${f}  berkas .env ikut terlacak`);
}

if (process.argv.includes("--history")) {
  const log = execFileSync("git", ["log", "--all", "-p", "--no-color", "--diff-filter=AM"], { encoding: "utf8", maxBuffer: 1 << 29 });
  scanText("(riwayat git)", log, hits);
  const envInHistory = execFileSync("git", ["log", "--all", "--name-only", "--format="], { encoding: "utf8", maxBuffer: 1 << 28 })
    .split("\n")
    .filter((p) => /(^|\/)\.env($|\.(?!example$))/.test(p));
  for (const p of new Set(envInHistory)) hits.push(`(riwayat git)  berkas ${p} pernah di-commit`);
}

if (hits.length) {
  console.error("Kemungkinan rahasia ditemukan (nilai sengaja tidak dicetak):");
  for (const h of hits) console.error("  - " + h);
  process.exit(1);
}
console.log(`Pemindaian rahasia bersih (${files.length} berkas${process.argv.includes("--history") ? " + riwayat git" : ""}).`);
