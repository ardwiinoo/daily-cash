import { uuidToBytes, utf8 } from "./encoding";

// AES-256-GCM lewat WebCrypto (PRD 7.3). Nonce 96 bit acak per enkripsi,
// disimpan di depan ciphertext: nonce(12) || ciphertext || tag(16).
// AAD = user_id || entry_id || key_version || v, supaya baris tidak bisa
// dipindah antar akun/entri tanpa terdeteksi.

export const NONCE_LEN = 12;
export const TAG_LEN = 16;
export const MAX_CIPHERTEXT_BYTES = 4096; // batas ciphertext entri (PRD 6.3)
export const CURRENT_KEY_VERSION = 1;
export const PAYLOAD_VERSION = 1;

/** entry_id tetap untuk dokumen vault (satu per pengguna); id entri dibuat acak oleh klien. */
export const VAULT_ENTRY_ID = "00000000-0000-4000-8000-000000000001";

export type AadParts = { userId: string; entryId: string; keyVersion: number; v: number };

const bs = (b: Uint8Array) => b as unknown as BufferSource;

export function buildAad({ userId, entryId, keyVersion, v }: AadParts): Uint8Array {
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 0xffff) throw new Error("key_version tidak valid");
  if (!Number.isInteger(v) || v < 1 || v > 0xff) throw new Error("v tidak valid");
  const out = new Uint8Array(16 + 16 + 2 + 1);
  out.set(uuidToBytes(userId), 0);
  out.set(uuidToBytes(entryId), 16);
  out[32] = (keyVersion >> 8) & 255;
  out[33] = keyVersion & 255;
  out[34] = v;
  return out;
}

export async function seal(key: CryptoKey, plaintext: Uint8Array, aad: Uint8Array): Promise<Uint8Array> {
  const nonce = new Uint8Array(NONCE_LEN);
  crypto.getRandomValues(nonce);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: bs(nonce), additionalData: bs(aad), tagLength: 128 }, key, bs(plaintext)));
  const out = new Uint8Array(NONCE_LEN + ct.length);
  out.set(nonce, 0);
  out.set(ct, NONCE_LEN);
  return out;
}

/** Melempar galat bila ciphertext, nonce, tag, atau AAD berubah. */
export async function open(key: CryptoKey, sealed: Uint8Array, aad: Uint8Array): Promise<Uint8Array> {
  if (sealed.length < NONCE_LEN + TAG_LEN) throw new Error("Data terenkripsi terlalu pendek");
  const nonce = sealed.slice(0, NONCE_LEN);
  const ct = sealed.slice(NONCE_LEN);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bs(nonce), additionalData: bs(aad), tagLength: 128 }, key, bs(ct));
  return new Uint8Array(pt);
}

// ---- Isi entri (PRD 7.2) ----

export type EntryPayload = {
  v: 1;
  /** bilangan bulat rupiah, > 0 */
  amt: number;
  type: "in" | "out";
  /** id kategori (didefinisikan di vault) */
  cat: string;
  note: string;
  /** waktu lokal ISO */
  ts: string;
};

export function validateEntryPayload(p: unknown): EntryPayload {
  const o = p as Record<string, unknown>;
  if (
    !o ||
    typeof o !== "object" ||
    o.v !== 1 ||
    !Number.isSafeInteger(o.amt) ||
    (o.amt as number) <= 0 ||
    (o.type !== "in" && o.type !== "out") ||
    typeof o.cat !== "string" ||
    o.cat.length === 0 ||
    o.cat.length > 64 ||
    typeof o.note !== "string" ||
    typeof o.ts !== "string"
  ) {
    throw new Error("Isi entri tidak valid");
  }
  return { v: 1, amt: o.amt as number, type: o.type, cat: o.cat, note: o.note, ts: o.ts };
}

export type EntryRef = { userId: string; entryId: string; keyVersion?: number };

export async function encryptEntry(key: CryptoKey, ref: EntryRef, payload: EntryPayload): Promise<Uint8Array> {
  const p = validateEntryPayload(payload);
  const aad = buildAad({ userId: ref.userId, entryId: ref.entryId, keyVersion: ref.keyVersion ?? CURRENT_KEY_VERSION, v: PAYLOAD_VERSION });
  const sealed = await seal(key, utf8(JSON.stringify(p)), aad);
  if (sealed.length > MAX_CIPHERTEXT_BYTES) throw new Error("Entri terlalu besar (maksimal 4 KB)");
  return sealed;
}

export async function decryptEntry(key: CryptoKey, ref: EntryRef, sealed: Uint8Array): Promise<EntryPayload> {
  const aad = buildAad({ userId: ref.userId, entryId: ref.entryId, keyVersion: ref.keyVersion ?? CURRENT_KEY_VERSION, v: PAYLOAD_VERSION });
  const pt = await open(key, sealed, aad);
  return validateEntryPayload(JSON.parse(new TextDecoder().decode(pt)));
}

// ---- Vault (pengaturan terenkripsi, PRD 7.2) ----

export type VaultPayload = { v: 1 } & Record<string, unknown>;

export const MAX_VAULT_BYTES = 65536;

export async function encryptVault(key: CryptoKey, userId: string, payload: VaultPayload, keyVersion = CURRENT_KEY_VERSION): Promise<Uint8Array> {
  if (payload?.v !== 1) throw new Error("Isi vault tidak valid");
  const aad = buildAad({ userId, entryId: VAULT_ENTRY_ID, keyVersion, v: PAYLOAD_VERSION });
  const sealed = await seal(key, utf8(JSON.stringify(payload)), aad);
  if (sealed.length > MAX_VAULT_BYTES) throw new Error("Vault terlalu besar");
  return sealed;
}

export async function decryptVault(key: CryptoKey, userId: string, sealed: Uint8Array, keyVersion = CURRENT_KEY_VERSION): Promise<VaultPayload> {
  const aad = buildAad({ userId, entryId: VAULT_ENTRY_ID, keyVersion, v: PAYLOAD_VERSION });
  const pt = JSON.parse(new TextDecoder().decode(await open(key, sealed, aad)));
  if (!pt || pt.v !== 1) throw new Error("Isi vault tidak valid");
  return pt;
}
