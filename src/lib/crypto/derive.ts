import { utf8 } from "./encoding";

// Penurunan kunci (PRD 6.1). HKDF-SHA-256 lewat WebCrypto, garam tetap aplikasi,
// `info` berbeda untuk tiga nilai. enc_key diturunkan langsung menjadi CryptoKey
// NON-EXTRACTABLE: byte kuncinya tidak pernah terbaca oleh JavaScript.

export const APP_SALT = utf8("kas-harian/v1");
export const INFO_ID = utf8("dc/id");
export const INFO_AUTH = utf8("dc/auth");
export const INFO_ENC = utf8("dc/enc");

const bs = (b: Uint8Array) => b as unknown as BufferSource;

/** HKDF-SHA-256 mentah (dipakai tes dengan vektor RFC 5869). */
export async function hkdfBits(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, lengthBytes: number): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey("raw", bs(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: bs(salt), info: bs(info) }, base, lengthBytes * 8);
  return new Uint8Array(bits);
}

export type AccountKeys = {
  /** penanda publik akun (dikirim ke server) */
  authLookup: Uint8Array;
  /** rahasia login (dikirim ke server; server hanya menyimpan argon2id-nya) */
  authSecret: Uint8Array;
  /** kunci enkripsi AES-256-GCM: tidak pernah meninggalkan perangkat */
  encKey: CryptoKey;
};

export async function deriveAccountKeys(entropy: Uint8Array): Promise<AccountKeys> {
  if (entropy.length !== 16) throw new Error("Entropi harus 16 byte");
  const authLookup = await hkdfBits(entropy, APP_SALT, INFO_ID, 32);
  const authSecret = await hkdfBits(entropy, APP_SALT, INFO_AUTH, 32);
  const base = await crypto.subtle.importKey("raw", bs(entropy), "HKDF", false, ["deriveKey"]);
  const encKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: bs(APP_SALT), info: bs(INFO_ENC) },
    base,
    { name: "AES-GCM", length: 256 },
    false, // non-extractable
    ["encrypt", "decrypt"],
  );
  return { authLookup, authSecret, encKey };
}
