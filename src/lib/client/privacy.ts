/**
 * Whether amounts are hidden on this device. Kept in localStorage and nowhere else: the choice belongs to the place
 * where the device is used. It is read synchronously, so a screen never shows an amount first and hides it later.
 */
const KEY = "kas.sembunyi";
const listeners = new Set<() => void>();
/** Used when the device refuses to store the choice. */
let here: boolean | null = null;

export function amountsHidden(): boolean {
  if (here !== null) return here;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setAmountsHidden(on: boolean): void {
  here = null;
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    here = on;
  }
  listeners.forEach((l) => l());
}

export function onAmountsHidden(l: () => void): () => void {
  listeners.add(l);
  addEventListener("storage", l); // another tab
  return () => {
    listeners.delete(l);
    removeEventListener("storage", l);
  };
}
