// @vitest-environment node
import { describe, expect, it } from "vitest";
import { entryAad, vaultAad } from "@/lib/crypto/aad";
import { fromHex, toHex, utf8 } from "@/lib/crypto/encoding";
import { importEncKey, open, openJson, parseEntryContent, seal, sealJson } from "@/lib/crypto/envelope";

const USER = "00000000-0000-4000-8000-000000000001";
const ENTRY = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const ENC_KEY = fromHex("2b438c2ce4b0aa7bb6d147c250abbab5755a51710cb727d8104a221ef7ce3013");
const PLAIN = '{"v":1,"amt":15000,"type":"out","cat":"makan","note":"tes","ts":"2026-12-20T05:00:00.000Z"}';
const VECTOR =
  "01000102030405060708090a0b5bcd49dedee0f7f617189cdc8ceb3b41d14ed251a98aafd889036fde3bdb026b861f1f89ce579a124c191bfecc925eca7222269cd5991a363a25bb7268d9ea294f6017d9ea4ac6faea9fde74d375be3d55642e61d0618f540ab8e146e377621fd5a04869d8d17ddce6160c";

describe("Entry encryption envelope", () => {
  it("Fixed envelope vector", async () => {
    const key = await importEncKey(ENC_KEY);
    const env = await seal(key, utf8(PLAIN), entryAad(USER, ENTRY, 1, 1), fromHex("000102030405060708090a0b"));
    expect(env).toHaveLength(120);
    expect(toHex(env)).toBe(VECTOR);
  });

  it("Round trip", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = entryAad(USER, ENTRY, 1, 1);
    const content = { v: 1, amt: 1000, type: "in", cat: "gaji", note: "", ts: "2026-12-20T05:00:00.000Z" };
    const env = await sealJson(key, content, aad);
    expect(await openJson(key, env, aad)).toEqual(content);
  });

  it("Flipped bit is rejected: every bit of the envelope", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = entryAad(USER, ENTRY, 1, 1);
    const env = fromHex(VECTOR);
    expect(await open(key, env, aad)).not.toBeNull();
    for (let i = 0; i < env.length; i++) {
      for (let bit = 0; bit < 8; bit++) {
        const bad = new Uint8Array(env);
        bad[i] ^= 1 << bit;
        expect(await open(key, bad, aad), `byte ${i} bit ${bit}`).toBeNull();
      }
    }
  });

  it("Nonce is not reused: same content twice differs", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = entryAad(USER, ENTRY, 1, 1);
    const a = await seal(key, utf8(PLAIN), aad);
    const b = await seal(key, utf8(PLAIN), aad);
    expect(toHex(a.slice(1, 13))).not.toBe(toHex(b.slice(1, 13)));
    expect(toHex(a)).not.toBe(toHex(b));
  });

  it("Wrong shape after decryption: not an entry", () => {
    const ok = { v: 1, amt: 1, type: "out", cat: "x", note: "", ts: "2026-12-20T05:00:00.000Z" };
    expect(parseEntryContent(ok)).not.toBeNull();
    expect(parseEntryContent({ ...ok, amt: 1.5 })).toBeNull();
    expect(parseEntryContent({ ...ok, amt: -3 })).toBeNull();
    expect(parseEntryContent({ ...ok, amt: 0 })).toBeNull();
    expect(parseEntryContent({ ...ok, note: "x".repeat(201) })).toBeNull();
    expect(parseEntryContent({ ...ok, note: "x".repeat(200) })).not.toBeNull();
    expect(parseEntryContent({ ...ok, type: "other" })).toBeNull();
    expect(parseEntryContent({ ...ok, v: 2 })).toBeNull();
    expect(parseEntryContent({ ...ok, sub: { id: "a", period: "2026-13" } })).toBeNull();
    expect(parseEntryContent({ ...ok, sub: { id: "a", period: "2026-12" } })).not.toBeNull();
    expect(parseEntryContent(null)).toBeNull();
  });

  it("Moved ciphertext is rejected: other entry, other user, other key version", async () => {
    const key = await importEncKey(ENC_KEY);
    const env = fromHex(VECTOR);
    expect(await open(key, env, entryAad(USER, OTHER, 1, 1))).toBeNull();
    expect(await open(key, env, entryAad(OTHER, ENTRY, 1, 1))).toBeNull();
    expect(await open(key, env, entryAad(USER, ENTRY, 2, 1))).toBeNull();
  });

  it("Entry and vault are separated", async () => {
    const key = await importEncKey(ENC_KEY);
    expect(await open(key, fromHex(VECTOR), vaultAad(USER, 1, 1))).toBeNull();
  });

  it("rejects too-short envelopes and a wrong version byte", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = entryAad(USER, ENTRY, 1, 1);
    expect(await open(key, new Uint8Array(10), aad)).toBeNull();
    const bad = fromHex(VECTOR);
    bad[0] = 2;
    expect(await open(key, bad, aad)).toBeNull();
  });
});

describe("Vault encryption envelope", () => {
  it("Vault round trip, with a fresh nonce on every write", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = vaultAad(USER, 1, 1);
    const vault = { v: 1, name: "tes", categories: [], subs: [], skips: {} };
    const a = await sealJson(key, vault, aad);
    const b = await sealJson(key, vault, aad);
    expect(toHex(a)).not.toBe(toHex(b));
    expect(await openJson(key, a, aad)).toEqual(vault);
  });

  it("Unreadable vault yields null (callers must not overwrite)", async () => {
    const key = await importEncKey(ENC_KEY);
    const aad = vaultAad(USER, 1, 1);
    const env = await sealJson(key, { v: 1 }, aad);
    env[env.length - 1] ^= 1;
    expect(await openJson(key, env, aad)).toBeNull();
  });
});

describe("Key storage on the device", () => {
  it("imports the key as non-extractable", async () => {
    const key = await importEncKey(ENC_KEY);
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });
});
