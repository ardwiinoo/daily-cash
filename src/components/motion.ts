/** A duration token in ms; 0 under reduced motion. */
export function motionMs(name: string): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v.endsWith("ms") ? parseFloat(v) : (parseFloat(v) || 0) * 1000;
}
