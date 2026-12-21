import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ciRaw = readFileSync(".github/workflows/ci.yml", "utf8");
const deployRaw = readFileSync(".github/workflows/deploy.yml", "utf8");
const ci = parse(ciRaw);
const deploy = parse(deployRaw);

type Step = { uses?: string; with?: Record<string, unknown>; run?: string; if?: string; env?: Record<string, string> };
const steps = (job: { steps: Step[] }) => job.steps;
const run = (job: { steps: Step[] }) => steps(job).map((s) => s.run ?? "").join("\n");

describe("CI quality gates", () => {
  it("runs every gate from AGENTS.md", () => {
    const text = run(ci.jobs.gates);
    for (const cmd of ["lint", "typecheck", "test:unit", "test:db", "test:e2e", "tokens", "budget", "scan:secrets", "audit:high", "check:pins", "check:migrations"])
      expect(text, cmd).toContain(`npm run ${cmd}`);
    expect(text).toMatch(/TZ=UTC npm run test:e2e/);
  });
});

describe("Trigger branches", () => {
  it("CI runs on pull requests and on pushes to main and v3", () => {
    expect(ci.on).toHaveProperty("pull_request");
    expect(ci.on.push.branches).toEqual(["main", "v3"]);
  });
  it("deploy runs after ci on main and v3, and manually with a sha input", () => {
    expect(deploy.on.workflow_run.workflows).toEqual(["ci"]);
    expect(deploy.on.workflow_run.branches).toEqual(["main", "v3"]);
    expect(deploy.on.workflow_dispatch.inputs.sha.required).toBe(true);
  });
  it("manual deploys only run from main or v3 and only after a successful push for workflow_run", () => {
    const cond = String(deploy.jobs.deploy.if);
    expect(cond).toContain("refs/heads/main");
    expect(cond).toContain("refs/heads/v3");
    expect(cond).toContain("conclusion == 'success'");
    expect(cond).toContain("event == 'push'");
  });
  it("images are pushed only for pushes to main or v3", () => {
    const push = String(ci.jobs.image.env.PUSH);
    expect(push).toContain("github.event_name == 'push'");
    expect(push).toContain("refs/heads/main");
    expect(push).toContain("refs/heads/v3");
    for (const s of steps(ci.jobs.image).filter((x) => x.run?.includes("docker push") || x.uses?.startsWith("docker/login-action")))
      expect(s.if).toContain("PUSH == 'true'");
  });
});

describe("Both images are scanned before any push", () => {
  const list = steps(ci.jobs.image);
  const idx = (pred: (s: Step) => boolean) => list.findIndex(pred);
  const builds = list.filter((s) => s.uses?.startsWith("docker/build-push-action"));
  const trivy = list.filter((s) => s.uses?.startsWith("aquasecurity/trivy-action"));

  it("builds the runner and migrate targets without pushing", () => {
    expect(builds.map((b) => b.with?.target).sort()).toEqual(["migrate", "runner"]);
    for (const b of builds) {
      expect(b.with?.push).toBe(false);
      expect(b.with?.load).toBe(true);
    }
  });
  it("scans each image at HIGH,CRITICAL with a non-zero exit code", () => {
    expect(trivy).toHaveLength(2);
    const refs = trivy.map((t) => String(t.with?.["image-ref"]));
    expect(refs.some((r) => r.includes("MIGRATE_IMAGE"))).toBe(true);
    expect(refs.some((r) => r.includes("env.IMAGE"))).toBe(true);
    for (const t of trivy) {
      expect(t.with?.severity).toBe("HIGH,CRITICAL");
      expect(t.with?.["exit-code"]).toBe("1");
    }
  });
  it("pushes ghcr.io/<repo>:<sha> and ghcr.io/<repo>-migrate:<sha> only after both scans", () => {
    const push = idx((s) => !!s.run?.includes("docker push"));
    const lastScan = Math.max(...trivy.map((t) => list.indexOf(t)));
    expect(push).toBeGreaterThan(lastScan);
    expect(ci.jobs.image.env.IMAGE).toBe("ghcr.io/${{ github.repository }}");
    expect(ci.jobs.image.env.MIGRATE_IMAGE).toBe("ghcr.io/${{ github.repository }}-migrate");
    expect(list[push].run).toContain('"$IMAGE:$GITHUB_SHA"');
    expect(list[push].run).toContain('"$MIGRATE_IMAGE:$GITHUB_SHA"');
  });
});

describe("Deploy command shape", () => {
  const text = run(deploy.jobs.deploy);
  it("runs exactly `deploy kas $SHA` over ssh with the env file on stdin", () => {
    expect(text).toMatch(/deployer@[^"]*" "deploy kas \$SHA" < "\$GITHUB_WORKSPACE\/\.deploy\.env"/);
  });
  it("has no app-deploy, compose, scp, or rsync", () => {
    expect(deployRaw).not.toMatch(/app-deploy kas/);
    expect(text).not.toMatch(/app-deploy|docker (compose|run)|scp |rsync /);
  });
  it("never prints container logs", () => {
    expect(text).not.toMatch(/docker logs|journalctl/);
  });
  it("gets secrets from Infisical prod via OIDC and removes secret material afterwards", () => {
    const inf = steps(deploy.jobs.deploy).find((s) => s.uses?.startsWith("Infisical/secrets-action"));
    expect(inf?.with?.method).toBe("oidc");
    expect(inf?.with?.["env-slug"]).toBe("prod");
    expect(deploy.permissions["id-token"]).toBe("write");
    expect(text).toContain("rm -f");
  });
  it("contains no inline secret values", () => {
    for (const line of deployRaw.split("\n")) if (/secrets\.|vars\./.test(line)) expect(line).toMatch(/\$\{\{ (secrets|vars)\.[A-Z_]+ \}\}/);
  });
});

describe("Missing image blocks redeploy", () => {
  it("validates the SHA, then checks both images exist, before Infisical or SSH", () => {
    const list = steps(deploy.jobs.deploy);
    const at = (needle: string) => list.findIndex((s) => (s.run ?? s.uses ?? "").includes(needle));
    const validate = at("scripts/check-sha.mjs");
    const exists = at("imagetools inspect");
    expect(validate).toBeGreaterThan(-1);
    expect(exists).toBeGreaterThan(validate);
    expect(at("Infisical/secrets-action")).toBeGreaterThan(exists);
    expect(at("ssh -i")).toBeGreaterThan(exists);
    const script = list[exists].run ?? "";
    expect(script).toContain('"$IMAGE:$SHA"');
    expect(script).toContain('"$MIGRATE_IMAGE:$SHA"');
  });
  it("passes the SHA through the environment, never interpolated into a script", () => {
    expect(String(deploy.jobs.deploy.env.SHA)).toContain("inputs.sha");
    for (const s of steps(deploy.jobs.deploy)) expect(s.run ?? "").not.toMatch(/\$\{\{\s*(inputs\.sha|github\.event\.workflow_run)/);
  });
});
