import type { VaultContent } from "./vault-model";

/** Whether this account has closed the guide. Missing means it has not. */
export const guideSeen = (v: VaultContent | null) => v?.prefs.guideSeen === true;

export const withGuideSeen = (v: VaultContent): VaultContent => (guideSeen(v) ? v : { ...v, prefs: { ...v.prefs, guideSeen: true } });
