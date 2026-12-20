import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
const deploy = parse(readFileSync(".github/workflows/deploy.yml", "utf8"));
const run = (job: { steps: { run?: string }[] }) => job.steps.map((s) => s.run ?? "").join("\n");

describe("CI quality gates", () => {
  it("runs every gate from AGENTS.md", () => {
    const text = run(ci.jobs.gates);
    for (const cmd of ["lint", "typecheck", "test:unit", "test:db", "test:e2e", "tokens", "budget", "scan:secrets", "audit:high", "check:pins"])
      expect(text, cmd).toContain(`npm run ${cmd}`);
    expect(text).toMatch(/TZ=UTC npm run test:e2e/);
  });
  it("scans the image with Trivy (HIGH,CRITICAL, non-zero exit) before the push step", () => {
    const steps = ci.jobs.image.steps as { uses?: string; with?: Record<string, string>; run?: string }[];
    const trivy = steps.findIndex((s) => s.uses?.startsWith("aquasecurity/trivy-action"));
    const push = steps.findIndex((s) => s.run?.includes("docker push"));
    expect(trivy).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(trivy);
    expect(steps[trivy].with?.severity).toBe("HIGH,CRITICAL");
    expect(steps[trivy].with?.["exit-code"]).toBe("1");
    const build = steps.find((s) => s.uses?.startsWith("docker/build-push-action"));
    expect(build?.with?.push).toBe(false);
  });
  it("only pushes images from main", () => {
    const steps = ci.jobs.image.steps as { if?: string; run?: string }[];
    expect(steps.find((s) => s.run?.includes("docker push"))?.if).toContain("refs/heads/main");
  });
});

describe("Deploy with no secret files on the server", () => {
  it("is the only deploy path: ssh to deployer running app-deploy kas <sha>", () => {
    const text = run(deploy.jobs.deploy);
    expect(text).toMatch(/deployer@/);
    expect(text).toContain("app-deploy kas $SHA");
    expect(text).not.toMatch(/docker (compose|run)|scp |rsync /);
  });
  it("gets secrets from Infisical via OIDC and never prints container logs", () => {
    const steps = deploy.jobs.deploy.steps as { uses?: string; with?: Record<string, string> }[];
    const inf = steps.find((s) => s.uses?.startsWith("Infisical/secrets-action"));
    expect(inf?.with?.method).toBe("oidc");
    expect(deploy.permissions["id-token"]).toBe("write");
    expect(run(deploy.jobs.deploy)).not.toMatch(/docker logs|journalctl/);
  });
  it("deploys only after a successful CI run on main, validates the SHA, and removes secret material", () => {
    expect(deploy.on.workflow_run.branches).toEqual(["main"]);
    expect(deploy.jobs.deploy.if).toContain("conclusion == 'success'");
    const text = run(deploy.jobs.deploy);
    expect(text).toContain("[0-9a-f]{40}");
    expect(text).toContain("rm -f");
  });
  it("contains no inline secret values", () => {
    const raw = readFileSync(".github/workflows/deploy.yml", "utf8");
    for (const line of raw.split("\n")) if (/secrets\.|vars\./.test(line)) expect(line).toMatch(/\$\{\{ (secrets|vars)\.[A-Z_]+ \}\}/);
  });
});
