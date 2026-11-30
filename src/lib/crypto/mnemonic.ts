import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { PHRASE_WORDS } from "./phrase-lite";

// Frasa pemulihan: 16 byte dari CSPRNG -> 12 kata BIP-39 (128 bit).
// Pustaka teraudit (@scure/bip39); tidak ada kode kata buatan sendiri.
// Modul ini memuat daftar kata (besar): di komponen klien impor secara DINAMIS (await import(...)).

export const WORDS = wordlist;
export { PHRASE_WORDS, generateEntropy, pickRetestIndices, checkRetest } from "./phrase-lite";

export function entropyToPhrase(entropy: Uint8Array): string[] {
  if (entropy.length !== 16) throw new Error("Entropi harus 16 byte");
  return entropyToMnemonic(entropy, wordlist).split(" ");
}

/** Normalisasi masukan pengguna: huruf kecil, spasi tunggal. Mengembalikan 12 kata atau null. */
export function parsePhrase(input: string | string[]): string[] | null {
  const words = (Array.isArray(input) ? input.join(" ") : input)
    .normalize("NFKD")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length !== PHRASE_WORDS) return null;
  return validateMnemonic(words.join(" "), wordlist) ? words : null;
}

/** 12 kata valid -> 16 byte entropi, atau null bila kata/checksum salah. */
export function phraseToEntropy(input: string | string[]): Uint8Array | null {
  const words = parsePhrase(input);
  if (!words) return null;
  try {
    return mnemonicToEntropy(words.join(" "), wordlist);
  } catch {
    return null;
  }
}
