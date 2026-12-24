// @vitest-environment node
import { describe, expect, it } from "vitest";
import { deriveKeys, deriveRaw, HKDF_SALT, LABEL_AUTH_LOOKUP, LABEL_AUTH_SECRET, LABEL_ENC_KEY } from "@/lib/crypto/keys";
import { toHex } from "@/lib/crypto/encoding";
import { entryAad, vaultAad } from "@/lib/crypto/aad";

const ZERO = new Uint8Array(16);

describe("Key derivation is locked and versioned", () => {
  it("Fixed test vector", () => {
    const k = deriveKeys(ZERO);
    expect(k.authLookup).toBe("jTyFQ6-RVfq_hfD95_yUj1F-hjdDjDf9OXSjwe2Wbhs");
    expect(k.authSecret).toBe("4sL5PS9Z9kBpNaJR1iDKOy_Y66aQrMEv1u-CWzaVSi8");
    expect(toHex(deriveRaw(ZERO, LABEL_AUTH_LOOKUP))).toBe("8d3c8543af9155fabf85f0fde7fc948f517e8637438c37fd3974a3c1ed966e1b");
    expect(toHex(deriveRaw(ZERO, LABEL_AUTH_SECRET))).toBe("e2c2f93d2f59f6406935a251d620ca3b2fd8eba690acc12fd6ef825b36954a2f");
    expect(toHex(k.encKey)).toBe("2b438c2ce4b0aa7bb6d147c250abbab5755a51710cb727d8104a221ef7ce3013");
  });

  it("Labels are independent", () => {
    const a = deriveKeys(ZERO);
    const other = new Uint8Array(16);
    other[15] = 1;
    const b = deriveKeys(other);
    expect(new Set([a.authLookup, a.authSecret, toHex(a.encKey)]).size).toBe(3);
    expect(b.authLookup).not.toBe(a.authLookup);
    expect(b.authSecret).not.toBe(a.authSecret);
    expect(toHex(b.encKey)).not.toBe(toHex(a.encKey));
  });

  it("Label drift is caught: constants match the locked values", () => {
    expect(HKDF_SALT).toBe("kas/v1/hkdf-salt");
    expect(LABEL_AUTH_LOOKUP).toBe("kas/v1/auth_lookup");
    expect(LABEL_AUTH_SECRET).toBe("kas/v1/auth_secret");
    expect(LABEL_ENC_KEY).toBe("kas/v1/enc_key");
  });

  it("rejects entropy of the wrong size", () => {
    expect(() => deriveKeys(new Uint8Array(32))).toThrow();
  });
});

describe("Unambiguous AAD", () => {
  const user = "00000000-0000-4000-8000-000000000001";
  const entry = "00000000-0000-4000-8000-000000000002";

  it("Fixed AAD vectors", () => {
    const e = entryAad(user, entry, 1, 1);
    expect(e).toHaveLength(53);
    expect(toHex(e)).toBe("6b61732f6161642f656e7472792f763100000000000040008000000000000001000000000000400080000000000000020000000101");
    const v = vaultAad(user, 1, 1);
    expect(v).toHaveLength(37);
    expect(toHex(v)).toBe("6b61732f6161642f7661756c742f7631000000000000400080000000000000010000000101");
  });

  it("changes when any field changes", () => {
    const base = toHex(entryAad(user, entry, 1, 1));
    expect(toHex(entryAad(entry, user, 1, 1))).not.toBe(base);
    expect(toHex(entryAad(user, entry, 2, 1))).not.toBe(base);
    expect(toHex(entryAad(user, entry, 1, 2))).not.toBe(base);
  });

  it("rejects non-canonical ids", () => {
    expect(() => entryAad("ABCDEF00-0000-4000-8000-000000000001", entry, 1, 1)).toThrow();
    expect(() => entryAad("nope", entry, 1, 1)).toThrow();
  });
});
