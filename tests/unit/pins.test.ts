import { describe, expect, it } from "vitest";
import { findUnpinned } from "../../scripts/check-pins";

const exact = { next: "16.5.3", prisma: "7.10.1", "@prisma/client": "7.10.1", "@prisma/adapter-pg": "7.10.1" };

describe("Core dependency versions pinned exactly", () => {
  it("passes for exact versions", () => {
    expect(findUnpinned({ dependencies: exact })).toEqual([]);
  });
  it("fails and names next for a caret range", () => {
    expect(findUnpinned({ dependencies: { ...exact, next: "^16.0.0" } })).toEqual(["next"]);
  });
  it("fails for tags and tilde and missing entries", () => {
    expect(findUnpinned({ dependencies: { ...exact, prisma: "latest", "@prisma/client": "~7.10.1" } })).toEqual([
      "prisma",
      "@prisma/client",
    ]);
    expect(findUnpinned({ dependencies: {} })).toHaveLength(4);
  });
});
