// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { buildCsp, newNonce } from "@/lib/server/csp";

const page = () => proxy(new NextRequest("https://kas.test/masuk"));

describe("Content Security Policy and headers", () => {
  it("Nonce differs per request and the policy names it", () => {
    const a = page();
    const b = page();
    const pa = a.headers.get("content-security-policy")!;
    const pb = b.headers.get("content-security-policy")!;
    const na = /'nonce-([^']+)'/.exec(pa)![1];
    const nb = /'nonce-([^']+)'/.exec(pb)![1];
    expect(na).not.toBe(nb);
    expect(newNonce()).not.toBe(newNonce());
  });

  it("Policy content: frame-ancestors none, no unsafe-inline for scripts, strict-dynamic", () => {
    const csp = page().headers.get("content-security-policy")!;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
  });

  it("only development adds unsafe-eval", () => {
    expect(buildCsp("n", true)).toContain("'unsafe-eval'");
    expect(buildCsp("n", false)).not.toContain("'unsafe-eval'");
  });

  it("sets the other headers on pages and on API responses (API gets no CSP)", () => {
    const p = page();
    expect(p.headers.get("x-content-type-options")).toBe("nosniff");
    expect(p.headers.get("referrer-policy")).toBe("same-origin");
    const api = proxy(new NextRequest("https://kas.test/api/vault"));
    expect(api.headers.get("x-content-type-options")).toBe("nosniff");
    expect(api.headers.get("content-security-policy")).toBeNull();
  });
});

describe("Service Worker is push only", () => {
  it("only the push helper touches the Service Worker API, and nothing caches", async () => {
    const { execSync } = await import("node:child_process");
    const files = execSync("git grep -l -i \"serviceWorker\" -- src public || true").toString().trim().split("\n").filter(Boolean);
    expect(files).toEqual(["src/lib/client/push.ts"]);
    const caches = execSync("git grep -n -E \"caches\\.|\\bcaches\\b\" -- src public || true").toString();
    expect(caches.trim()).toBe("");
  });
});
