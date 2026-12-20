import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { LIMIT_BYTES, measure, overBudget } from "../../scripts/budget";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Build a synthetic .next dir: one page route whose chunk gzips to roughly `bytes`. */
function fakeBuild(chunkBytes: number, opts: { missing?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "budget-"));
  dirs.push(dir);
  mkdirSync(join(dir, "static/chunks"), { recursive: true });
  mkdirSync(join(dir, "server/app/page"), { recursive: true });
  mkdirSync(join(dir, "server/app/lazy"), { recursive: true });
  writeFileSync(join(dir, "app-path-routes-manifest.json"), JSON.stringify({ "/page": "/", "/api/x/route": "/api/x" }));
  if (!opts.missing) writeFileSync(join(dir, "static/chunks/main.js"), randomBytes(chunkBytes)); // incompressible
  writeFileSync(join(dir, "static/chunks/poly.js"), randomBytes(50_000));
  writeFileSync(join(dir, "static/chunks/page.js"), randomBytes(1000));
  writeFileSync(join(dir, "static/chunks/lazy.js"), randomBytes(90_000));
  writeFileSync(
    join(dir, "server/app/page/build-manifest.json"),
    JSON.stringify({ polyfillFiles: ["static/chunks/poly.js"], rootMainFiles: ["static/chunks/main.js"] }),
  );
  writeFileSync(
    join(dir, "server/app/page_client-reference-manifest.js"),
    `const p0 = "/_next/static/chunks/", p1 = "server/chunks/ssr/";\nconst s = [p1+"server-only.js", p0+"page.js"];`,
  );
  return dir;
}

describe("Route exceeds budget", () => {
  it("fails a route one byte over 150 KiB and names it; exactly 150 KiB passes", () => {
    expect(LIMIT_BYTES).toBe(153600);
    expect(overBudget([{ route: "/ok", bytes: LIMIT_BYTES }])).toEqual([]);
    expect(overBudget([{ route: "/big", bytes: LIMIT_BYTES + 1 }]).map((r) => r.route)).toEqual(["/big"]);
  });

  it("counts root main files and the page's client chunks, not polyfills, lazy chunks, or server chunks", () => {
    const [r] = measure(fakeBuild(10_000));
    expect(r.route).toBe("/");
    expect(r.files.sort()).toEqual(["static/chunks/main.js", "static/chunks/page.js"]);
    expect(r.bytes).toBeGreaterThan(10_900);
    expect(r.bytes).toBeLessThan(12_000);
  });

  it("a synthetic build whose initial JS is over the limit is reported over budget", () => {
    const sizes = measure(fakeBuild(LIMIT_BYTES + 5000));
    expect(overBudget(sizes).map((s) => s.route)).toEqual(["/"]);
  });

  it("ignores route handlers (no client JS)", () => {
    expect(measure(fakeBuild(1000)).map((r) => r.route)).toEqual(["/"]);
  });

  it("fails loudly when a referenced chunk is missing instead of under-counting", () => {
    expect(() => measure(fakeBuild(1000, { missing: true }))).toThrow(/chunk not found/);
  });
});
