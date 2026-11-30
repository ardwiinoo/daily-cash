// Uang = bilangan bulat rupiah (PRD 7.2). Tidak ada Float.

export const MAX_AMOUNT = 9_999_999_999;

export function formatRupiah(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  return `${n < 0 ? "-" : ""}Rp ${abs.toLocaleString("id-ID")}`;
}

export type NumpadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "000" | "back" | "clear";

/** Reducer numpad: angka bertambah di kanan; melewati batas = diabaikan. */
export function applyKey(amount: number, key: NumpadKey): number {
  if (key === "clear") return 0;
  if (key === "back") return Math.floor(amount / 10);
  const next = key === "000" ? amount * 1000 : amount * 10 + Number(key);
  return next > MAX_AMOUNT ? amount : next;
}

/** Ambil bilangan bulat dari teks bebas (mis. "15.000" -> 15000); kosong = 0. */
export function parseAmount(text: string): number {
  const digits = text.replace(/\D/g, "");
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n <= MAX_AMOUNT ? n : MAX_AMOUNT;
}
