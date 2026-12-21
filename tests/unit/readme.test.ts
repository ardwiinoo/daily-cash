import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanText } from "../../scripts/scan-secrets";

const readme = readFileSync("README.md", "utf8");

describe("README contract check", () => {
  it("documents the owner role before the runtime role", () => {
    const owner = readme.indexOf("`kas`");
    const app = readme.indexOf("`kas_app`");
    expect(owner).toBeGreaterThan(-1);
    expect(app).toBeGreaterThan(owner);
  });
  it("names both secrets, the production environment, and GHCR visibility", () => {
    for (const needle of ["DATABASE_URL", "MIGRATE_DATABASE_URL", "`production`", "GHCR", "public or pullable"])
      expect(readme, needle).toContain(needle);
  });
  it("lists the GitHub variable and secret names it asks the owner to set", () => {
    for (const name of ["INFISICAL_IDENTITY_ID", "INFISICAL_DOMAIN", "INFISICAL_PROJECT_SLUG", "DEPLOY_HOST", "DEPLOY_KNOWN_HOSTS", "DEPLOY_PUBLIC_HOST", "DEPLOY_SSH_KEY"])
      expect(readme, name).toContain(name);
  });
});

describe("README holds no secrets", () => {
  it("has no secret-shaped content", () => {
    expect(scanText("README.md", readme)).toEqual([]);
  });
});
