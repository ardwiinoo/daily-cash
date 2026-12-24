// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readJson } from "@/lib/server/body";
import { logEvent } from "@/lib/server/log";
import { checkOrigin } from "@/lib/server/origin";
import { LIMITS, RateLimiter } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/api/client-ip";

const req = (init: RequestInit & { headers?: Record<string, string> }) => new Request("https://kas.test/api/x", init);

describe("Origin check on mutating requests", () => {
  const host = "kas.test";
  const post = (origin?: string) => req({ method: "POST", headers: { host, ...(origin ? { origin } : {}) } });

  it("Cross-site post is rejected with bad_origin", async () => {
    const res = checkOrigin(post("https://evil.example"), true)!;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "bad_origin" });
  });
  it("Missing origin is rejected", () => expect(checkOrigin(post(), true)?.status).toBe(403));
  it("Same origin passes", () => expect(checkOrigin(post("https://kas.test"), true)).toBeNull());
  it("http origin is rejected in production, accepted outside it", () => {
    expect(checkOrigin(post("http://kas.test"), true)?.status).toBe(403);
    expect(checkOrigin(post("http://kas.test"), false)).toBeNull();
  });
  it("applies to PUT, PATCH and DELETE, not to GET", () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) expect(checkOrigin(req({ method, headers: { host } }), true)?.status).toBe(403);
    expect(checkOrigin(req({ method: "GET", headers: { host } }), true)).toBeNull();
  });
});

describe("Request size and shape limits", () => {
  const json = (body: string, type = "application/json") => req({ method: "POST", headers: { "content-type": type }, body });

  it("Oversized body: 413 and the body was not parsed", async () => {
    const r = await readJson(json(JSON.stringify({ a: "x".repeat(200 * 1024) })));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.res.status).toBe(413);
  });
  it("Wrong content type: 415", async () => {
    const r = await readJson(json("{}", "text/plain"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.res.status).toBe(415);
  });
  it("parses valid JSON and rejects invalid JSON with 400", async () => {
    const good = await readJson(json('{"a":1}'));
    expect(good).toEqual({ ok: true, value: { a: 1 } });
    const bad = await readJson(json("{nope"));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.res.status).toBe(400);
  });
});

describe("Rate limits without raw IPs", () => {
  it("Eleventh sign-in from one IP is limited with a Retry-After", () => {
    const rl = new RateLimiter(() => 1_000_000);
    const { max, windowMs } = LIMITS.loginIp;
    for (let i = 0; i < 10; i++) expect(rl.hit("login-ip", "2.2.2.2", max, windowMs).allowed).toBe(true);
    const eleventh = rl.hit("login-ip", "2.2.2.2", max, windowMs);
    expect(eleventh.allowed).toBe(false);
    expect(eleventh.retryAfter).toBeGreaterThan(0);
  });

  it("Spoofed first entry does not help: the last X-Forwarded-For entry is used", () => {
    const ips = ["9.9.9.1", "9.9.9.2", "9.9.9.3"].map((f) => clientIp(req({ headers: { "x-forwarded-for": `${f}, 2.2.2.2` } })));
    expect(ips).toEqual(["2.2.2.2", "2.2.2.2", "2.2.2.2"]);
  });

  it("Per-account failure limit counts failures from any IP, resets on success", () => {
    const rl = new RateLimiter(() => 5);
    const { max, windowMs } = LIMITS.loginAccountFailures;
    for (let i = 0; i < 5; i++) rl.fail("login-acct", "lookup-1", windowMs);
    expect(rl.blocked("login-acct", "lookup-1", max, windowMs).blocked).toBe(true);
    expect(rl.blocked("login-acct", "lookup-2", max, windowMs).blocked).toBe(false);
    rl.reset("login-acct", "lookup-1");
    expect(rl.blocked("login-acct", "lookup-1", max, windowMs).blocked).toBe(false);
  });

  it("window expires", () => {
    let now = 0;
    const rl = new RateLimiter(() => now);
    for (let i = 0; i < 11; i++) rl.hit("login-ip", "1.1.1.1", 10, 900_000);
    expect(rl.hit("login-ip", "1.1.1.1", 10, 900_000).allowed).toBe(false);
    now = 900_001;
    expect(rl.hit("login-ip", "1.1.1.1", 10, 900_000).allowed).toBe(true);
  });

  it("No raw IP kept: keys are hashes, and the raw value appears nowhere", () => {
    const rl = new RateLimiter(() => 1);
    rl.hit("login-ip", "203.0.113.77", 10, 1000);
    rl.fail("login-acct", "lookup-secret-value", 1000);
    const keys = rl.keysForTest().join(" ");
    expect(keys).not.toContain("203.0.113.77");
    expect(keys).not.toContain("lookup-secret-value");
    expect(keys).toContain(createHash("sha256").update("login-ip\u0000203.0.113.77").digest("hex").slice(0, 32));
  });
});

describe("No readable data on the server (logging)", () => {
  it("emits one JSON line with only event, status and duration", () => {
    const lines: string[] = [];
    logEvent("auth.login", 401, 12.6, (l) => lines.push(l));
    expect(lines).toEqual(['{"ev":"auth.login","status":401,"ms":13}']);
  });
  it("drops event names that could carry data", () => {
    const lines: string[] = [];
    logEvent("login for user 123 from 1.2.3.4", 200, 1, (l) => lines.push(l));
    expect(lines).toEqual([]);
  });
});
