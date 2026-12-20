import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type Violation = { file: string; line: number; kind: "hex" | "px" | "font-size" | "color-fn" };

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const PX = /(?<![\w-])-?\d*\.?\d+px\b/;
const FONT_SIZE = /font-size\s*:\s*(?!var\()\S/;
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
  });
  return out;
}

export function isTokenFile(file: string): boolean {
  return file.split(sep).join("/").endsWith("src/styles/tokens.css");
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
    .filter((f) => !isTokenFile(f) && !f.split(sep).includes("generated"))
    .flatMap((f) => scanText(relative(process.cwd(), f), readFileSync(f, "utf8")));
}

if (process.argv[1]?.endsWith("scan-tokens.ts")) {
  const found = scanDir("src");
  for (const v of found) console.error(`${v.file}:${v.line} literal ${v.kind} outside tokens.css`);
  if (found.length) process.exit(1);
  console.log("tokens ok");
}
