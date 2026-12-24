import { concat, utf8 } from "./encoding";

/** Envelope: 0x01 | nonce(12) | ciphertext | tag(16). The version byte is also in the AAD. */
export const ENVELOPE_VERSION = 1;
export const NONCE_LENGTH = 12;
export const TAG_LENGTH = 16;
export const MIN_ENVELOPE = 1 + NONCE_LENGTH + TAG_LENGTH + 1;

export type EntryContent = {
  v: 1;
  amt: number;
  type: "in" | "out";
  cat: string;
  note: string;
  ts: string;
  sub?: { id: string; period: string };
};

/** Imports raw key bytes as a NON-extractable AES-GCM key. */
export function importEncKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** `nonce` is only for the fixed test vector; production code never passes it. */
export async function seal(
  key: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
  nonce?: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = nonce ?? crypto.getRandomValues(new Uint8Array(NONCE_LENGTH));
  if (iv.length !== NONCE_LENGTH) throw new Error("bad nonce");
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: TAG_LENGTH * 8 }, key, plaintext),
  );
  return concat(new Uint8Array([ENVELOPE_VERSION]), iv, ct);
}

/** Returns null when the envelope is malformed or fails authentication. */
export async function open(
  key: CryptoKey,
  envelope: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (envelope.length < MIN_ENVELOPE || envelope[0] !== ENVELOPE_VERSION) return null;
  const iv = envelope.slice(1, 1 + NONCE_LENGTH);
  const ct = envelope.slice(1 + NONCE_LENGTH);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: TAG_LENGTH * 8 }, key, ct),
    );
  } catch {
    return null;
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Shape check for a decrypted entry. Anything else is treated as unreadable. */
export function parseEntryContent(value: unknown): EntryContent | null {
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (o.v !== 1) return null;
  if (typeof o.amt !== "number" || !Number.isSafeInteger(o.amt) || o.amt <= 0) return null;
  if (o.type !== "in" && o.type !== "out") return null;
  if (typeof o.cat !== "string" || typeof o.note !== "string" || [...o.note].length > 200) return null;
  if (typeof o.ts !== "string" || !ISO.test(o.ts)) return null;
  if (o.sub !== undefined) {
    const s = o.sub as Record<string, unknown> | null;
    if (typeof s !== "object" || s === null || typeof s.id !== "string" || typeof s.period !== "string" || !PERIOD.test(s.period))
      return null;
  }
  return o as unknown as EntryContent;
}

export async function sealJson(key: CryptoKey, value: unknown, aad: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return seal(key, utf8(JSON.stringify(value)), aad);
}

export async function openJson(key: CryptoKey, envelope: Uint8Array<ArrayBuffer>, aad: Uint8Array<ArrayBuffer>): Promise<unknown | null> {
  const plain = await open(key, envelope, aad);
  if (!plain) return null;
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}
