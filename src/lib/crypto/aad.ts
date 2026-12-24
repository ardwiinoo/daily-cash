import { concat, utf8, uuidBytes } from "./encoding";

/** Fixed-width binary AAD so concatenation is never ambiguous. LOCKED (see the crypto spec). */
const ENTRY_TAG = "kas/aad/entry/v1"; // 16 bytes
const VAULT_TAG = "kas/aad/vault/v1"; // 16 bytes

function u32be(n: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error("bad u32");
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, false);
  return out;
}

function u8(n: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(n) || n < 0 || n > 255) throw new Error("bad u8");
  return new Uint8Array([n]);
}

/** 53 bytes: tag(16) | user_id(16) | entry_id(16) | key_version(4, BE) | v(1). */
export function entryAad(userId: string, entryId: string, keyVersion: number, v: number): Uint8Array<ArrayBuffer> {
  return concat(utf8(ENTRY_TAG), uuidBytes(userId), uuidBytes(entryId), u32be(keyVersion), u8(v));
}

/** 37 bytes: tag(16) | user_id(16) | key_version(4, BE) | v(1). */
export function vaultAad(userId: string, keyVersion: number, v: number): Uint8Array<ArrayBuffer> {
  return concat(utf8(VAULT_TAG), uuidBytes(userId), u32be(keyVersion), u8(v));
}
