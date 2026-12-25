import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTokenFile, scanDir, scanText } from "../../scripts/scan-tokens";

const tokens = readFileSync("src/styles/tokens.css", "utf8");

describe("All styling goes through tokens", () => {
  it("flags a hex color in a component file with file and line", () => {
    const v = scanText("src/components/a.module.css", ".a {\n  color: #fff;\n}\n");
    expect(v).toEqual([{ file: "src/components/a.module.css", line: 2, kind: "hex" }]);
  });
  it("flags pixel values and literal font-size", () => {
    const kinds = scanText("a.css", "a{padding: 12px; font-size: 1rem}").map((v) => v.kind);
    expect(kinds).toEqual(expect.arrayContaining(["px", "font-size"]));
  });
  it("Motion respects user preference: a literal duration outside tokens is reported with file and line", () => {
    expect(scanText("b.css", ".a {\n  animation: enter 200ms;\n}")).toEqual([{ file: "b.css", line: 2, kind: "duration" }]);
    expect(scanText("b.css", ".a { transition: opacity .2s; }").map((v) => v.kind)).toEqual(["duration"]);
    expect(scanText("b.css", ".a { animation: enter var(--motion-base); }")).toEqual([]);
  });
  it("allows var() usage", () => {
    expect(scanText("a.css", "a{color: var(--color-text); font-size: var(--font-size-md)}")).toEqual([]);
  });
  it("does not report a line marked token-ok", () => {
    expect(scanText("a.css", "a{ color: #fff; } /* token-ok */")).toEqual([]);
  });
  it("excludes tokens.css itself", () => {
    expect(isTokenFile("src/styles/tokens.css")).toBe(true);
    expect(isTokenFile("src\\styles\\tokens.css")).toBe(true);
    expect(isTokenFile("src/styles/base.css")).toBe(false);
  });
  it("the real source tree is clean", () => {
    expect(scanDir("src")).toEqual([]);
  });
  it("tokens.css may contain hex and px", () => {
    expect(scanText("src/styles/tokens.css", tokens).length).toBeGreaterThan(0); // proves the file would fail if scanned
    expect(isTokenFile("src/styles/tokens.css")).toBe(true);
  });
});

describe("Typography and spacing", () => {
  const px = (name: string) => Number(new RegExp(`--${name}:\\s*(\\d+(?:\\.\\d+)?)px`).exec(tokens)?.[1]);
  it("has no font-size token below 12px", () => {
    const sizes = [...tokens.matchAll(/--font-size-[a-z]+:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });
  it("has inputs-capable base size of at least 16px", () => {
    expect(px("font-size-md")).toBeGreaterThanOrEqual(16);
  });
  it("spacing tokens are multiples of 4px", () => {
    const vals = [...tokens.matchAll(/--space-\d+:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(vals.length).toBeGreaterThan(0);
    for (const v of vals) expect(v % 4).toBe(0);
  });
  it("radii are 12, 16, and 999", () => {
    expect([px("radius-md"), px("radius-lg"), px("radius-pill")]).toEqual([12, 16, 999]);
  });
  it("uses Inter with tabular figures", () => {
    expect(tokens).toMatch(/Inter/);
    expect(readFileSync("src/styles/base.css", "utf8")).toMatch(/tabular-nums/);
  });
  it("Chart duration: one movement plus the spread between bars ends within 400 to 700ms, and 0 under reduced motion", () => {
    const ms = (name: string) => [...tokens.matchAll(new RegExp(`--${name}:\\s*(\\d+)ms`, "g"))].map((m) => Number(m[1]));
    const [one, spread, total] = ["motion-chart", "motion-chart-spread", "motion-chart-total"].map(ms);
    expect(one[0]).toBeGreaterThanOrEqual(400);
    expect(one[0] + spread[0]).toBe(total[0]);
    expect(total[0]).toBeLessThanOrEqual(700);
    expect([one[1], spread[1], total[1]]).toEqual([0, 0, 0]);
  });
  it("motion tokens are 150-250ms and reduced under prefers-reduced-motion", () => {
    const ms = [...tokens.matchAll(/--motion-(?:fast|base|slow):\s*(\d+)ms/g)].map((m) => Number(m[1]));
    expect(ms.slice(0, 3).every((v) => v >= 150 && v <= 250)).toBe(true);
    expect(tokens).toMatch(/prefers-reduced-motion: reduce/);
  });
});
