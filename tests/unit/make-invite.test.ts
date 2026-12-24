// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { makeInvite } from "../../scripts/make-invite";

describe("Owner creates invites: local script", () => {
  it("Owner script output: token once, SQL with the hash only", () => {
    const { token, sql } = makeInvite();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const hash = createHash("sha256").update(token).digest("hex");
    expect(sql).toContain(hash);
    expect(sql).not.toContain(token);
    expect(sql).toMatch(/^INSERT INTO invites \(token_hash, expires_at, grants_owner\) VALUES \('[0-9a-f]{64}', now\(\) \+ interval '7 days', true\);$/);
  });
  it("every run gives a different token", () => {
    expect(makeInvite().token).not.toBe(makeInvite().token);
  });
});
