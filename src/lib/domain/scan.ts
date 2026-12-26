import type { Receipt } from "./receipt";
import type { VaultContent } from "./vault-model";

/** Shared by the device and the server. */
export const MAX_IMAGE_BYTES = 1_572_864;
export const MAX_IMAGE_SIDE = 1280;

export type Quota = { used: number; cap: number; user_used: number; user_cap: number; resets_at: string };
export type ScanResult = Receipt & { quota: Quota };

export const leftToday = (q: Quota) => Math.max(0, q.cap - q.used);
export const myLeft = (q: Quota) => Math.max(0, q.user_cap - q.user_used);

/** Raised when the explanation changes in a way that needs a new "yes". */
export const CONSENT = 1;

/** The answer lives in the encrypted vault, so the server cannot see it. */
export function mayScan(v: VaultContent | null): boolean {
  const s = v?.prefs.scan;
  return typeof s === "object" && s !== null && (s as { v?: unknown }).v === CONSENT;
}

export function withConsent(v: VaultContent, at: string | null): VaultContent {
  const prefs = { ...v.prefs };
  if (at === null) delete prefs.scan;
  else prefs.scan = { v: CONSENT, at };
  return { ...v, prefs };
}
