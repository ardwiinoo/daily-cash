import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { toBase64Url, utf8 } from "./encoding";

/**
 * LOCKED. Changing any value below makes every existing account unreadable.
 * The test vectors in tests/unit/crypto-keys.test.ts pin them.
 */
export const HKDF_SALT = "kas/v1/hkdf-salt";
export const LABEL_AUTH_LOOKUP = "kas/v1/auth_lookup";
export const LABEL_AUTH_SECRET = "kas/v1/auth_secret";
export const LABEL_ENC_KEY = "kas/v1/enc_key";
const KEY_LENGTH = 32;

export type DerivedKeys = {
  /** Unpadded base64url of 32 bytes. Sent to the server to find the account. */
  authLookup: string;
  /** Unpadded base64url of 32 bytes. Sent to the server; stored only as an argon2id hash. */
  authSecret: string;
  /** 32 raw bytes. Never leaves the client. Zero it after importing the CryptoKey. */
  encKey: Uint8Array<ArrayBuffer>;
};

function derive(entropy: Uint8Array, label: string): Uint8Array<ArrayBuffer> {
  return hkdf(sha256, entropy, utf8(HKDF_SALT), utf8(label), KEY_LENGTH);
}

export function deriveKeys(entropy: Uint8Array): DerivedKeys {
  if (entropy.length !== 16) throw new Error("entropy must be 16 bytes");
  const lookup = derive(entropy, LABEL_AUTH_LOOKUP);
  const secret = derive(entropy, LABEL_AUTH_SECRET);
  return {
    authLookup: toBase64Url(lookup),
    authSecret: toBase64Url(secret),
    encKey: derive(entropy, LABEL_ENC_KEY),
  };
}

/** Same derivation, for tests that want the raw bytes of the two server-facing values. */
export function deriveRaw(entropy: Uint8Array, label: string): Uint8Array<ArrayBuffer> {
  return derive(entropy, label);
}
