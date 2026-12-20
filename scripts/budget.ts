import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export const LIMIT_BYTES = 150 * 1024; // 150 KiB gzip of initial JS per route

export type RouteSize = { route: string; bytes: number; files: string[] };

function chunkRefs(text: string): string[] {
  const out = new Set<string>();
  // The manifest declares prefix variables (names vary per manifest), e.g.
  //   const p0 = "/_next/static/chunks/", p1 = "server/chunks/ssr/";
  const prefixes = new Map<string, string>();
  for (const decl of text.matchAll(/const\s+((?:p\d+\s*=\s*"[^"]*"\s*,?\s*)+);/g))
    for (const m of decl[1].matchAll(/(p\d+)\s*=\s*"([^"]*)"/g)) prefixes.set(m[1], m[2]);
  const add = (path: string) => {
    const rel = path.replace(/^\/_next\//, "");
    if (rel.startsWith("static/chunks/") && rel.endsWith(".js")) out.add(rel);
  };
  for (const m of text.matchAll(/"((?:\/_next\/)?static\/chunks\/[^"]+\.js)"/g)) add(m[1]);
  for (const m of text.matchAll(/(p\d+)\+"([^"]+\.js)"/g)) {
    const prefix = prefixes.get(m[1]);
    if (prefix !== undefined) add(prefix + m[2]);
  }
  return [...out];
}

/** Initial JS of one app route: root main files + the page's own client chunks (no nomodule polyfills). */
export function initialFiles(buildDir: string, routeDir: string): string[] {
  const files = new Set<string>();
  const bm = join(buildDir, "server/app", routeDir, "page/build-manifest.json");
  if (existsSync(bm)) {
    const m = JSON.parse(readFileSync(bm, "utf8"));
    // polyfillFiles are loaded with `nomodule`: modern browsers never download them.
    for (const f of m.rootMainFiles ?? []) if (f.endsWith(".js")) files.add(f);
  }
  const cm = join(buildDir, "server/app", routeDir, "page_client-reference-manifest.js");
  if (existsSync(cm)) for (const f of chunkRefs(readFileSync(cm, "utf8"))) files.add(f);
  return [...files];
}

export function measure(buildDir: string): RouteSize[] {
  const routes = JSON.parse(readFileSync(join(buildDir, "app-path-routes-manifest.json"), "utf8")) as Record<string, string>;
  const out: RouteSize[] = [];
  for (const [appPath, route] of Object.entries(routes)) {
    if (!appPath.endsWith("/page")) continue; // route handlers ship no client JS
    const routeDir = appPath.replace(/\/page$/, "").replace(/^\//, "");
    const files = initialFiles(buildDir, routeDir);
    const bytes = files.reduce((sum, f) => {
      const p = join(buildDir, f);
      // A referenced chunk that is missing would silently under-count; fail loudly instead.
      if (!existsSync(p)) throw new Error(`budget: referenced chunk not found: ${f}`);
      return sum + gzipSync(readFileSync(p)).length;
    }, 0);
    out.push({ route, bytes, files });
  }
  return out;
}

/** Routes over the limit. Exactly at the limit passes; one byte more fails. */
export function overBudget(sizes: { route: string; bytes: number }[], limit = LIMIT_BYTES) {
  return sizes.filter((s) => s.bytes > limit);
}

if (process.argv[1]?.endsWith("budget.ts")) {
  if (!existsSync(".next")) {
    console.error("no .next build found; run `npm run build` first");
    process.exit(2);
  }
  const sizes = measure(".next");
  for (const s of sizes) console.log(`${s.route.padEnd(16)} ${(s.bytes / 1024).toFixed(1)} KiB gzip (${s.files.length} files)`);
  const bad = overBudget(sizes);
  for (const b of bad) console.error(`OVER BUDGET ${b.route}: ${b.bytes} bytes > ${LIMIT_BYTES}`);
  if (bad.length) process.exit(1);
  console.log("budget ok");
}
