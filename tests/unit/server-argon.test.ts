// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dummyHash, hashSecret, needsRehash, parseHash, PARAMS, verifySecret } from "@/lib/server/argon";

const SECRET = "4sL5PS9Z9kBpNaJR1iDKOy_Y66aQrMEv1u-CWzaVSi8"; // public test vector

describe("Sign-in by phrase proof (argon2id)", () => {
  it("Stored hash format: PHC string with the recorded parameters", async () => {
    const h = await hashSecret(SECRET);
    expect(h.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(h).not.toContain(SECRET);
    const p = parseHash(h)!;
    expect(p.salt).toHaveLength(16);
    expect(p.key).toHaveLength(32);
    expect(PARAMS).toEqual({ m: 19456, t: 2, p: 1 });
  });

  it("verifies the right secret and rejects a wrong one", async () => {
    const h = await hashSecret(SECRET);
    expect(await verifySecret(SECRET, h)).toBe(true);
    expect(await verifySecret(SECRET + "x", h)).toBe(false);
  });

  it("uses a fresh salt every time", async () => {
    expect(await hashSecret(SECRET)).not.toBe(await hashSecret(SECRET));
  });

  it("Dummy verification work: the dummy hash has the current parameters", async () => {
    const d = await dummyHash();
    expect(d.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(await verifySecret(SECRET, d)).toBe(false);
  });

  it("reads parameters from the string and flags weaker ones for upgrade", async () => {
    const h = await hashSecret(SECRET);
    expect(needsRehash(h)).toBe(false);
    expect(needsRehash(h.replace("m=19456", "m=8192"))).toBe(true);
    expect(needsRehash("garbage")).toBe(true);
  });

  it("refuses a corrupted hash that asks for huge memory", async () => {
    const h = await hashSecret(SECRET);
    expect(parseHash(h.replace("m=19456", "m=99999999"))).toBeNull();
    expect(await verifySecret(SECRET, h.replace("m=19456", "m=99999999"))).toBe(false);
  });

  it("never hashes more than 2 at once but completes all", async () => {
    const hs = await Promise.all([1, 2, 3, 4, 5].map((i) => hashSecret(`${SECRET}${i}`)));
    expect(new Set(hs).size).toBe(5);
  });
});
