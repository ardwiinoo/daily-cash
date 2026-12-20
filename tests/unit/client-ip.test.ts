import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/api/client-ip";

describe("Rantai X-Forwarded-For (Client IP)", () => {
  it("uses the last entry of X-Forwarded-For", () => {
    const req = new Request("http://x/", { headers: { "x-forwarded-for": "1.1.1.1, 2.2.2.2" } });
    expect(clientIp(req)).toBe("2.2.2.2");
  });
  it("returns null without the header", () => {
    expect(clientIp(new Request("http://x/"))).toBeNull();
  });
});
