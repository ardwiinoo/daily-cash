import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { isValidSha } from "../../scripts/check-sha.mjs";

const good = "0123456789abcdef0123456789abcdef01234567";

describe("Malformed SHA is rejected", () => {
  it("accepts exactly 40 lowercase hex characters", () => {
    expect(isValidSha(good)).toBe(true);
  });
  it.each([
    ["too short", "abc"],
    ["uppercase", good.toUpperCase()],
    ["41 characters", good + "a"],
    ["non-hex", "g".repeat(40)],
    ["empty", ""],
    ["with whitespace or newline", good + "\n"],
    ["shell metacharacters", "$(id)" + "a".repeat(35)],
  ])("rejects %s", (_n, v) => {
    expect(isValidSha(v)).toBe(false);
  });
  it("the CLI exits non-zero for a bad value and zero for a good one", () => {
    const run = (v: string) => spawnSync(process.execPath, ["scripts/check-sha.mjs", v], { encoding: "utf8" });
    expect(run("abc").status).toBe(1);
    expect(run(good).status).toBe(0);
  });
});
