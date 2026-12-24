import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";

/**
 * The English word list is large, so callers get it through a dynamic import. Nothing outside
 * the sign-up and sign-in screens imports this module statically.
 */
export async function loadWordlist(): Promise<string[]> {
  const mod = await import("@scure/bip39/wordlists/english.js");
  return mod.wordlist;
}

/** 12 words from 128 bits of `getRandomValues`. Held in memory only; never persisted or sent. */
export function generatePhrase(wordlist: string[]): string {
  const entropy = new Uint8Array(16);
  crypto.getRandomValues(entropy);
  const phrase = entropyToMnemonic(entropy, wordlist);
  entropy.fill(0);
  return phrase;
}

export function normalizePhrase(input: string): string {
  return input.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
}

/** Exactly 12 words, all in the list, valid BIP-39 checksum. */
export function isValidPhrase(input: string, wordlist: string[]): boolean {
  const phrase = normalizePhrase(input);
  if (phrase.split(" ").length !== 12) return false;
  return validateMnemonic(phrase, wordlist);
}

/** The 16 entropy bytes of a valid phrase (the only input to key derivation). */
export function phraseToEntropy(input: string, wordlist: string[]): Uint8Array<ArrayBuffer> {
  const phrase = normalizePhrase(input);
  if (!isValidPhrase(phrase, wordlist)) throw new Error("invalid phrase");
  return mnemonicToEntropy(phrase, wordlist);
}

/** `count` distinct random positions (0-based) in ascending order, for the re-entry check. */
export function pickCheckPositions(count = 3, total = 12): number[] {
  const picked = new Set<number>();
  const buf = new Uint32Array(1);
  while (picked.size < count) {
    crypto.getRandomValues(buf);
    picked.add(buf[0] % total);
  }
  return [...picked].sort((a, b) => a - b);
}
