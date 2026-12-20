import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const compose = parse(readFileSync("compose.yaml", "utf8"));
const svc = compose.services.kas;
const dockerfile = readFileSync("Dockerfile", "utf8");

describe("Address binding", () => {
  it("publishes the port to 127.0.0.1 only", () => {
    expect(svc.ports).toEqual(["127.0.0.1:3003:3003"]);
    for (const p of svc.ports as string[]) expect(p.startsWith("127.0.0.1:")).toBe(true);
  });
});

describe("Container configuration check", () => {
  it("is read-only, drops all capabilities, and forbids new privileges", () => {
    expect(svc.read_only).toBe(true);
    expect(svc.cap_drop).toEqual(["ALL"]);
    expect(svc.security_opt).toContain("no-new-privileges:true");
  });
  it("runs as a non-root numeric user, in compose and in the image", () => {
    expect(String(svc.user)).toMatch(/^[1-9]\d*(:\d+)?$/);
    expect(dockerfile).toMatch(/^USER\s+[1-9]\d*(:[1-9]\d*)?\s*$/m);
  });
  it("has tmpfs for writable paths, a memory limit, and a healthcheck on /api/healthz", () => {
    expect(svc.tmpfs).toEqual(expect.arrayContaining(["/tmp"]));
    expect(svc.mem_limit).toBeTruthy();
    expect(JSON.stringify(svc.healthcheck)).toContain("/api/healthz");
  });
  it("contains no secret values: no environment block, secrets come from a tmpfs env_file", () => {
    expect(svc.environment).toBeUndefined();
    expect(svc.env_file).toEqual(["/run/secrets/kas/env"]);
    const raw = readFileSync("compose.yaml", "utf8");
    expect(raw).not.toMatch(/postgres(ql)?:\/\/[^\s]*:[^\s@]*@/i);
    expect(raw).not.toMatch(/PASSWORD|SECRET|TOKEN|PRIVATE KEY/);
  });
  it(".env.example has only empty values", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/^[A-Z_]+=$/);
  });
});
