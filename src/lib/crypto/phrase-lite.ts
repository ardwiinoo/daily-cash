// Bagian frasa yang TIDAK butuh daftar kata BIP-39 (supaya tidak ikut terunduh di halaman awal).
// Daftar kata (±12 KB gzip) hanya dimuat saat benar-benar perlu lewat import dinamis ke ./mnemonic.

export const PHRASE_WORDS = 12;

export function generateEntropy(): Uint8Array {
  const e = new Uint8Array(16);
  crypto.getRandomValues(e);
  return e;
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
