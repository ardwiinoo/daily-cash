import type { ComponentType } from "react";

/**
 * A screen's code, loaded on demand and remembered for the next visit. Unlike React.lazy, the request can start
 * together with the app start, and a failure can be shown as an ordinary error screen.
 */
export type ScreenSource = { now: () => ComponentType | null; load: () => Promise<ComponentType> };

export function screenSource(get: () => Promise<ComponentType>): ScreenSource {
  let ready: ComponentType | null = null;
  return { now: () => ready, load: async () => (ready ??= await get()) };
}
