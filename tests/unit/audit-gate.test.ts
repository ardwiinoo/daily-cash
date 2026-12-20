import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("High audit finding", () => {
  it("the audit gate is npm audit at level high, so any high finding exits non-zero", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts["audit:high"]).toBe("npm audit --audit-level=high");
  });
});
