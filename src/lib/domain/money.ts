/** Amounts are whole rupiah (integers). Never floats, never parsed from locale text. */
export const MAX_AMOUNT = 9_999_999_999;

/** Numpad: append a digit. A leading zero disappears naturally (0*10+7 = 7). Over the cap is ignored. */
export function pressDigit(current: number, digit: number): number {
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) return current;
  const next = current * 10 + digit;
  return next > MAX_AMOUNT ? current : next;
}

export const backspace = (current: number): number => Math.floor(current / 10);

/** 15000 -> "15.000" */
export function formatRupiah(n: number): string {
  const s = String(Math.trunc(Math.abs(n)));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Digits (with optional '.' or spaces) to an integer; null when there is nothing usable or it is too big. */
export function parseDigits(text: string): number | null {
  const digits = text.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n > MAX_AMOUNT ? null : n;
}
