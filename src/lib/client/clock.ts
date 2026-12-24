/** The only places UI code reads the clock; domain functions always receive "today" as an argument. */
export const nowMs = (): number => Date.now();
export const nowIso = (): string => new Date().toISOString();
export const nowDate = (): Date => new Date();
