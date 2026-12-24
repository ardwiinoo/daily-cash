// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ABSOLUTE_MS, cleanDeviceLabel, clearCookie, COOKIE_NAME, decide, hashToken, newToken, readToken, sessionCookie } from "@/lib/server/session";

const DAY = 24 * 3600 * 1000;
const T0 = new Date("2026-12-24T00:00:00Z");

describe("Session cookie and token", () => {
  it("Cookie attributes", () => {
    const c = sessionCookie("x".repeat(43));
    expect(c.startsWith(`${COOKIE_NAME}=`)).toBe(true);
    for (const a of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) expect(c).toContain(a);
    expect(c).not.toMatch(/Domain/i);
    expect(COOKIE_NAME).toBe("__Host-session");
    expect(clearCookie()).toContain("Max-Age=0");
  });

  it("256-bit token, only the SHA-256 is derived for storage", () => {
    const { token, hash } = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toHaveLength(32);
    expect(hash.equals(hashToken(token))).toBe(true);
    expect(hash.toString("hex")).not.toContain(token);
    expect(newToken().token).not.toBe(token);
  });

  it("reads only a well-formed token from the cookie header", () => {
    const t = "a".repeat(43);
    const req = (cookie?: string) => new Request("https://x.test/", { headers: cookie ? { cookie } : {} });
    expect(readToken(req(`other=1; ${COOKIE_NAME}=${t}`))).toBe(t);
    expect(readToken(req(`${COOKIE_NAME}=short`))).toBeNull();
    expect(readToken(req(`session=${t}`))).toBeNull();
    expect(readToken(req())).toBeNull();
  });

  it("Renewal: used again after 25 hours renews, within a day keeps", () => {
    expect(decide({ createdAt: new Date(+T0 - 5 * DAY), lastUsedAt: new Date(+T0 - 25 * 3600e3) }, T0)).toBe("renew");
    expect(decide({ createdAt: new Date(+T0 - 5 * DAY), lastUsedAt: new Date(+T0 - 23 * 3600e3) }, T0)).toBe("keep");
  });

  it("Absolute lifetime: 181 days since creation is expired even if used daily", () => {
    expect(decide({ createdAt: new Date(+T0 - 181 * DAY), lastUsedAt: new Date(+T0 - 3600e3) }, T0)).toBe("expired");
    expect(decide({ createdAt: new Date(+T0 - 179 * DAY), lastUsedAt: new Date(+T0 - 3600e3) }, T0)).toBe("keep");
    expect(ABSOLUTE_MS).toBe(180 * DAY);
  });

  it("Label length: truncated to 40 characters, never throws, never the full user agent", () => {
    expect([...cleanDeviceLabel("x".repeat(41))]).toHaveLength(40);
    expect(cleanDeviceLabel(undefined)).toBe("Perangkat");
    expect(cleanDeviceLabel("  \n ")).toBe("Perangkat");
    expect(cleanDeviceLabel("HP\u0000kamar")).toBe("HP kamar");
  });
});
