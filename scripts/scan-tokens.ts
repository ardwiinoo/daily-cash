import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export type Violation = { file: string; line: number; kind: "hex" | "px" | "font-size" | "color-fn" | "duration" };

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const PX = /(?<![\w-])-?\d*\.?\d+px\b/;
const FONT_SIZE = /font-size\s*:\s*(?!var\()\S/;
/** A literal time in a stylesheet, such as `200ms` or `.2s`. */
const DURATION = /(?<![\w.-])\d*\.?\d+m?s\b/;
const COLOR_FN = /\b(?:rgb|rgba|hsl|hsla)\(/;

/** Scan one file's text. Lines carrying a `token-ok` comment are exempt. */
export function scanText(file: string, text: string): Violation[] {
  const out: Violation[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.includes("token-ok")) return;
    const add = (kind: Violation["kind"]) => out.push({ file, line: i + 1, kind });
    if (HEX.test(line)) add("hex");
    if (COLOR_FN.test(line)) add("color-fn");
    if (PX.test(line)) add("px");
    if (FONT_SIZE.test(line)) add("font-size");
    if (file.endsWith(".css") && DURATION.test(line)) add("duration");
  });
  return out;
}

// Accept both separators regardless of the host OS (a Windows path must work on Linux CI too).
const toPosix = (p: string) => p.replace(/\\/g, "/");

export function isTokenFile(file: string): boolean {
  return toPosix(file).endsWith("src/styles/tokens.css");
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(css|tsx?)$/.test(name)) acc.push(p);
  }
  return acc;
}

export function scanDir(root: string): Violation[] {
  return walk(root)
    .filter((f) => !isTokenFile(f) && !toPosix(f).split("/").includes("generated"))
    .flatMap((f) => scanText(relative(process.cwd(), f), readFileSync(f, "utf8")));
}

if (process.argv[1]?.endsWith("scan-tokens.ts")) {
  const found = scanDir("src");
  for (const v of found) console.error(`${v.file}:${v.line} literal ${v.kind} outside tokens.css`);
  if (found.length) process.exit(1);
  console.log("tokens ok");
}
