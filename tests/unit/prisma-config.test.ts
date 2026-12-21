import { afterEach, describe, expect, it, vi } from "vitest";

async function datasourceUrl(env: Record<string, string | undefined>): Promise<string | undefined> {
  vi.resetModules();
  for (const k of ["DATABASE_URL", "MIGRATE_DATABASE_URL"]) delete process.env[k];
  for (const [k, v] of Object.entries(env)) if (v !== undefined) process.env[k] = v;
  const mod = await import("../../prisma.config");
  return (mod.default as { datasource?: { url?: string } }).datasource?.url;
}

afterEach(() => {
  delete process.env.DATABASE_URL;
  delete process.env.MIGRATE_DATABASE_URL;
});

describe("Only the migration URL is used", () => {
  it("prefers MIGRATE_DATABASE_URL when both are set", async () => {
    expect(await datasourceUrl({ DATABASE_URL: "app-url", MIGRATE_DATABASE_URL: "owner-url" })).toBe("owner-url");
  });
  it("does not fall back to DATABASE_URL (the app role)", async () => {
    expect(await datasourceUrl({ DATABASE_URL: "app-url" })).toBe("");
  });
});
