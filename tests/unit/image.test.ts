import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Normalize line endings and drop comment lines so checks see only instructions.
const dockerfile = readFileSync("Dockerfile", "utf8")
  .replace(/\r\n/g, "\n")
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("#"))
  .join("\n");

/** Text of one Dockerfile target: from its FROM ... AS <name> up to the next FROM. */
function stage(name: string): string {
  const parts = dockerfile.split(/^FROM /m).slice(1);
  const hit = parts.find((p) => new RegExp(`\\bAS ${name}\\s*$`).test(p.split("\n")[0]));
  if (!hit) throw new Error(`stage ${name} not found`);
  return hit;
}

const runner = stage("runner");
const migrate = stage("migrate");

describe("Address binding", () => {
  it("the runner stage fixes PORT=3003 and exposes only 3003", () => {
    expect(runner).toMatch(/PORT=3003/);
    const exposes = [...runner.matchAll(/^EXPOSE\s+(.+)$/gm)].map((m) => m[1].trim());
    expect(exposes).toEqual(["3003"]);
  });
  it("the repository defines no host port mapping (no compose file)", () => {
    expect(existsSync("compose.yaml")).toBe(false);
    expect(existsSync("compose.yml")).toBe(false);
    expect(existsSync("docker-compose.yml")).toBe(false);
  });
});

describe("Container configuration check", () => {
  it("runner ends with a numeric non-root USER and starts the standalone server", () => {
    expect(runner).toMatch(/^USER 10001:10001\s*$/m);
    expect(runner).toMatch(/^CMD \["node", "server\.js"\]\s*$/m);
  });
  it("runner has no Prisma CLI and no migration variables", () => {
    expect(runner).not.toMatch(/prisma/i);
    expect(runner).not.toMatch(/MIGRATE_/);
    expect(runner).not.toMatch(/\bENV [^\n]*(PASSWORD|SECRET|TOKEN|DATABASE_URL)/);
  });
  it(".env.example has only empty values", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/^[A-Z_]+=$/);
  });
});

describe("No compose file in the repo", () => {
  it("no tracked file tells people to run a compose file", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "-z"], { encoding: "utf8" })
      .split("\0")
      .filter((f) => f && !f.startsWith("openspec/") && !f.startsWith("tests/") && f !== "package-lock.json" && existsSync(f));
    const offenders = files.filter((f) => /docker[ -]compose|\bcompose (up|run|-f)\b/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("Migrate target contents", () => {
  it("runs as the non-root numeric user", () => {
    expect(migrate).toMatch(/^USER 10001:10001\s*$/m);
  });
  it("CMD runs prisma migrate deploy with the migration env file only", () => {
    const cmd = /^CMD (\[.*\])\s*$/m.exec(migrate)?.[1];
    expect(cmd).toBeTruthy();
    const args = JSON.parse(cmd as string) as string[];
    expect(args).toContain("--env-file=/run/secrets/migrate.env");
    expect(args.slice(-2)).toEqual(["migrate", "deploy"]);
    expect(args.join(" ")).not.toMatch(/app\.env/);
  });
  it("copies no application code", () => {
    const copies = [...migrate.matchAll(/^COPY (?:--\S+ )*(.+)$/gm)].map((m) => m[1]);
    const joined = copies.join("\n");
    expect(joined).toMatch(/prisma\.config\.ts/);
    expect(joined).toMatch(/\bprisma\b/);
    expect(joined).not.toMatch(/(^|\s)src(\/|\s|$)|\.next|public|\bCOPY \. /);
  });
});
