import { hkdfSync, randomUUID, webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_CIPHERTEXT_BYTES, VAULT_ENTRY_ID, buildAad, decryptEntry, decryptVault, encryptEntry, encryptVault, open, seal } from "@/lib/crypto/aead";
import { APP_SALT, INFO_AUTH, INFO_ENC, INFO_ID, deriveAccountKeys, hkdfBits } from "@/lib/crypto/derive";
import { fromB64u, toB64u } from "@/lib/crypto/encoding";
import { WORDS, checkRetest, entropyToPhrase, generateEntropy, parsePhrase, phraseToEntropy, pickRetestIndices } from "@/lib/crypto/mnemonic";

const hex = (s: string) => Uint8Array.from(Buffer.from(s, "hex"));
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("HKDF-SHA-256", () => {
  it("cocok dengan vektor uji RFC 5869 (kasus 1)", async () => {
    const okm = await hkdfBits(
      hex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b"),
      hex("000102030405060708090a0b0c"),
      hex("f0f1f2f3f4f5f6f7f8f9"),
      42,
    );
    expect(toHex(okm)).toBe("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865");
  });

  it("cocok dengan vektor uji RFC 5869 (kasus 3: garam dan info kosong)", async () => {
    const okm = await hkdfBits(hex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b"), new Uint8Array(0), new Uint8Array(0), 42);
    expect(toHex(okm)).toBe("8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8");
  });
});

describe("penurunan kunci akun (PRD 6.1)", () => {
  const entropy = hex("000102030405060708090a0b0c0d0e0f");

  it("tiga nilai berbeda, deterministik, dan cocok dengan implementasi pembanding (node:crypto)", async () => {
    const k = await deriveAccountKeys(entropy);
    const ref = (info: Uint8Array) => new Uint8Array(hkdfSync("sha256", entropy, APP_SALT, info, 32));
    expect(toHex(k.authLookup)).toBe(toHex(ref(INFO_ID)));
    expect(toHex(k.authSecret)).toBe(toHex(ref(INFO_AUTH)));
    expect(toHex(k.authLookup)).not.toBe(toHex(k.authSecret));
    const again = await deriveAccountKeys(entropy);
    expect(toHex(again.authLookup)).toBe(toHex(k.authLookup));
  });

  it("enc_key non-extractable dan sama dengan HKDF(info=dc/enc)", async () => {
    const k = await deriveAccountKeys(entropy);
    expect(k.encKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", k.encKey)).rejects.toThrow();
    // kunci pembanding dari byte HKDF independen harus bisa membuka ciphertext enc_key
    const refBytes = new Uint8Array(hkdfSync("sha256", entropy, APP_SALT, INFO_ENC, 32));
    const refKey = await webcrypto.subtle.importKey("raw", refBytes, "AES-GCM", false, ["decrypt"]);
    const aad = buildAad({ userId: randomUUID(), entryId: randomUUID(), keyVersion: 1, v: 1 });
    const sealed = await seal(k.encKey, new TextEncoder().encode("halo"), aad);
    const pt = await webcrypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12), additionalData: aad }, refKey, sealed.slice(12));
    expect(new TextDecoder().decode(pt)).toBe("halo");
  });

  it("enc_key tidak bisa diturunkan dari auth_lookup/auth_secret (info berbeda, keluaran berbeda)", async () => {
    const k = await deriveAccountKeys(entropy);
    const encBytes = new Uint8Array(hkdfSync("sha256", entropy, APP_SALT, INFO_ENC, 32));
    expect(toHex(encBytes)).not.toBe(toHex(k.authLookup));
    expect(toHex(encBytes)).not.toBe(toHex(k.authSecret));
  });

  it("menolak entropi bukan 16 byte", async () => {
    await expect(deriveAccountKeys(new Uint8Array(15))).rejects.toThrow();
  });
});

describe("frasa pemulihan BIP-39", () => {
  it("cocok dengan vektor uji BIP-39 resmi", () => {
    expect(entropyToPhrase(hex("00000000000000000000000000000000")).join(" ")).toBe(
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    );
    expect(entropyToPhrase(hex("7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f")).join(" ")).toBe(
      "legal winner thank year wave sausage worth useful legal winner thank yellow",
    );
    expect(entropyToPhrase(hex("ffffffffffffffffffffffffffffffff")).join(" ")).toBe(
      "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong",
    );
  });

  it("menghasilkan 12 kata valid dari daftar kata dan bisa dibalik ke entropi yang sama", () => {
    for (let i = 0; i < 50; i++) {
      const e = generateEntropy();
      const words = entropyToPhrase(e);
      expect(words).toHaveLength(12);
      for (const w of words) expect(WORDS).toContain(w);
      expect(toHex(phraseToEntropy(words)!)).toBe(toHex(e));
    }
  });

  it("entropi acak: 200 frasa semuanya berbeda", () => {
    const seen = new Set(Array.from({ length: 200 }, () => entropyToPhrase(generateEntropy()).join(" ")));
    expect(seen.size).toBe(200);
  });

  it("menolak jumlah kata salah, kata asing, dan checksum salah; menerima huruf besar dan spasi ganda", () => {
    const ok = "legal winner thank year wave sausage worth useful legal winner thank yellow";
    expect(parsePhrase(ok)).not.toBeNull();
    expect(parsePhrase("  LEGAL  winner thank year wave sausage worth useful legal winner thank yellow ")).not.toBeNull();
    expect(parsePhrase(ok.split(" ").slice(0, 11).join(" "))).toBeNull();
    expect(parsePhrase(ok.replace("yellow", "yellowx"))).toBeNull();
    expect(parsePhrase(ok.replace("yellow", "abandon"))).toBeNull(); // checksum salah
  });

  it("uji ulang: 3 posisi berbeda, urut, dan jawaban dicek", () => {
    const phrase = entropyToPhrase(generateEntropy());
    for (let i = 0; i < 100; i++) {
      const idx = pickRetestIndices();
      expect(idx).toHaveLength(3);
      expect(new Set(idx).size).toBe(3);
      expect([...idx].sort((a, b) => a - b)).toEqual(idx);
      for (const n of idx) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(12);
      }
    }
    const idx = [1, 5, 9];
    expect(checkRetest(phrase, idx, idx.map((i) => phrase[i]))).toBe(true);
    expect(checkRetest(phrase, idx, [phrase[1], phrase[5], "salah"])).toBe(false);
    expect(checkRetest(phrase, idx, idx.map((i) => ` ${phrase[i].toUpperCase()} `))).toBe(true);
  });
});

describe("AES-256-GCM dan AAD (PRD 7.3)", () => {
  const userId = randomUUID();
  const entryId = randomUUID();
  const payload = { v: 1 as const, amt: 25000, type: "out" as const, cat: "makan", note: "bakso", ts: "2026-12-01T12:00:00+07:00" };

  async function key() {
    return (await deriveAccountKeys(generateEntropy())).encKey;
  }

  it("enkripsi lalu dekripsi mengembalikan isi yang sama; nonce berbeda tiap kali", async () => {
    const k = await key();
    const a = await encryptEntry(k, { userId, entryId }, payload);
    const b = await encryptEntry(k, { userId, entryId }, payload);
    expect(toHex(a.slice(0, 12))).not.toBe(toHex(b.slice(0, 12)));
    expect(await decryptEntry(k, { userId, entryId }, a)).toEqual(payload);
  });

  it("ciphertext tidak memuat nominal/kategori/catatan terbaca", async () => {
    const k = await key();
    const sealed = Buffer.from(await encryptEntry(k, { userId, entryId }, payload)).toString("latin1");
    for (const s of ["25000", "makan", "bakso"]) expect(sealed).not.toContain(s);
  });

  it("satu bit diubah di mana pun (nonce, isi, tag) ditolak", async () => {
    const k = await key();
    const sealed = await encryptEntry(k, { userId, entryId }, payload);
    for (let i = 0; i < sealed.length; i++) {
      const bad = sealed.slice();
      bad[i] ^= 1 << (i % 8);
      await expect(decryptEntry(k, { userId, entryId }, bad)).rejects.toThrow();
    }
  });

  it("ciphertext dipindah ke user lain, entri lain, atau key_version lain ditolak", async () => {
    const k = await key();
    const sealed = await encryptEntry(k, { userId, entryId }, payload);
    await expect(decryptEntry(k, { userId: randomUUID(), entryId }, sealed)).rejects.toThrow();
    await expect(decryptEntry(k, { userId, entryId: randomUUID() }, sealed)).rejects.toThrow();
    await expect(decryptEntry(k, { userId, entryId, keyVersion: 2 }, sealed)).rejects.toThrow();
  });

  it("kunci berbeda tidak bisa membuka", async () => {
    const sealed = await encryptEntry(await key(), { userId, entryId }, payload);
    await expect(decryptEntry(await key(), { userId, entryId }, sealed)).rejects.toThrow();
  });

  it("menolak data terpotong dan isi entri tidak valid", async () => {
    const k = await key();
    const aad = buildAad({ userId, entryId, keyVersion: 1, v: 1 });
    await expect(open(k, new Uint8Array(20), aad)).rejects.toThrow();
    await expect(encryptEntry(k, { userId, entryId }, { ...payload, amt: 1.5 })).rejects.toThrow();
    await expect(encryptEntry(k, { userId, entryId }, { ...payload, amt: 0 })).rejects.toThrow();
    await expect(encryptEntry(k, { userId, entryId }, { ...payload, type: "x" as never })).rejects.toThrow();
  });

  it("menolak entri di atas 4 KB", async () => {
    await expect(encryptEntry(await key(), { userId, entryId }, { ...payload, note: "x".repeat(MAX_CIPHERTEXT_BYTES) })).rejects.toThrow(/4 KB/);
  });

  it("AAD memuat user_id, entry_id, key_version, v dalam urutan tetap (35 byte)", () => {
    const aad = buildAad({ userId, entryId, keyVersion: 258, v: 1 });
    expect(aad).toHaveLength(35);
    expect([aad[32], aad[33], aad[34]]).toEqual([1, 2, 1]);
  });

  it("vault: bulat-balik, terikat ke pengguna, dan tidak bisa dipakai sebagai entri", async () => {
    const k = await key();
    const v = { v: 1 as const, name: "Viona", target: 3000000 };
    const sealed = await encryptVault(k, userId, v);
    expect(await decryptVault(k, userId, sealed)).toEqual(v);
    await expect(decryptVault(k, randomUUID(), sealed)).rejects.toThrow();
    await expect(decryptEntry(k, { userId, entryId: randomUUID() }, sealed)).rejects.toThrow();
    expect(Buffer.from(sealed).toString("latin1")).not.toContain("Viona");
    expect(VAULT_ENTRY_ID).not.toBe(entryId);
  });
});

describe("base64url", () => {
  it("bulat-balik dan menolak masukan tidak kanonik", () => {
    for (let n = 0; n < 40; n++) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      expect(Array.from(fromB64u(toB64u(b))!)).toEqual(Array.from(b));
    }
    expect(fromB64u("AA=")).toBeNull();
    expect(fromB64u("AB")).toBeNull(); // bit sisa bukan nol
    expect(fromB64u("a b")).toBeNull();
    expect(fromB64u("A")).toBeNull();
  });
});
