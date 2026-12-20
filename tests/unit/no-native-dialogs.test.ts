import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

async function lint(code: string) {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [res] = await eslint.lintText(code, { filePath: "src/components/sample.ts" });
  return res.messages.filter((m) => m.severity === 2);
}

describe("Feedback without native dialogs", () => {
  it("fails lint for window.confirm", async () => {
    expect((await lint("export const f = () => window.confirm('x');\n")).length).toBeGreaterThan(0);
  });
  it("fails lint for bare alert and prompt", async () => {
    expect((await lint("export const f = () => { alert('x'); prompt('y'); };\n")).length).toBeGreaterThanOrEqual(2);
  });
  it("passes for clean code", async () => {
    expect(await lint("export const f = () => 1;\n")).toEqual([]);
  });
});
