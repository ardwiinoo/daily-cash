import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { check, ratio } from "../../scripts/contrast";

const css = readFileSync("src/styles/tokens.css", "utf8");

describe("Pastel palette with verified contrast", () => {
  it("all token pairs meet their minimum ratio", () => {
    expect(check(css)).toEqual([]);
  });
  it("computes known WCAG ratios", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
  it("fails and names a pair whose ratio is below 4.5", () => {
    // #858585 on #ffffff is about 3.7:1; use a value just under 4.5 against the surface
    const weak = css.replace(/--color-text-secondary:\s*#[0-9a-f]{6}/i, "--color-text-secondary: #777777");
    const fails = check(weak);
    expect(ratio("#777777", "#ffffff")).toBeLessThan(4.5);
    expect(fails.map((f) => `${f.fg}/${f.bg}`)).toContain("color-text-secondary/color-surface");
  });
  it("uses the product palette values on the product background", () => {
    expect(css).toMatch(/--color-bg:\s*#fbf8f3/i);
    expect(css).toMatch(/--color-text:\s*#2b2520/i);
    expect(css).toMatch(/--color-text-secondary:\s*#6f675b/i);
    expect(css).toMatch(/--color-primary:\s*#2d5f86/i);
    expect(css).toMatch(/--mint-fill:\s*#cdebdd/i);
    expect(css).toMatch(/--muda-ink:\s*#8a3f69/i);
  });
});
