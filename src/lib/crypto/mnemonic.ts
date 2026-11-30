import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

// Frasa pemulihan: 16 byte dari CSPRNG -> 12 kata BIP-39 (128 bit).
// Pustaka teraudit (@scure/bip39); tidak ada kode kata buatan sendiri.

export const WORDS = wordlist;
export const PHRASE_WORDS = 12;

export function generateEntropy(): Uint8Array {
  const e = new Uint8Array(16);
  crypto.getRandomValues(e);
  return e;
}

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

/** Pilih 3 posisi acak berbeda (0..11), urut naik, untuk uji ulang. */
export function pickRetestIndices(count = 3, total = PHRASE_WORDS): number[] {
  const chosen = new Set<number>();
  const buf = new Uint32Array(1);
  while (chosen.size < count) {
    // tolak-ulang agar tanpa bias modulo
    do crypto.getRandomValues(buf);
    while (buf[0] >= Math.floor(0x100000000 / total) * total);
    chosen.add(buf[0] % total);
  }
  return [...chosen].sort((a, b) => a - b);
}

export function checkRetest(phrase: string[], indices: number[], answers: string[]): boolean {
  if (indices.length !== answers.length) return false;
  return indices.every((idx, i) => (answers[i] ?? "").trim().toLowerCase() === phrase[idx]);
}
