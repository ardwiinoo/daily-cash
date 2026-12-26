import { createHash } from "node:crypto";

/**
 * In-process counters keyed by a SHA-256 of a namespace and value, so a raw IP or auth_lookup
 * is never stored or logged. Single instance only; counters reset when the process restarts.
 */
export const LIMITS = {
  loginIp: { max: 10, windowMs: 15 * 60_000 },
  loginAccountFailures: { max: 5, windowMs: 15 * 60_000 },
  inviteCheckIp: { max: 20, windowMs: 60 * 60_000 },
  scanUser: { max: 10, windowMs: 60 * 60_000 },
} as const;

type Bucket = { count: number; start: number };

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private now: () => number = Date.now) {}

  private key(ns: string, value: string): string {
    return createHash("sha256").update(`${ns}\u0000${value}`).digest("hex").slice(0, 32);
  }

  private live(k: string, windowMs: number): Bucket | undefined {
    const b = this.buckets.get(k);
    if (!b) return undefined;
    if (this.now() - b.start >= windowMs) {
      this.buckets.delete(k);
      return undefined;
    }
    return b;
  }

  /** Counts this attempt. `allowed` is false once the count would exceed `max`. */
  hit(ns: string, value: string, max: number, windowMs: number): { allowed: boolean; retryAfter: number } {
    this.prune(windowMs);
    const k = this.key(ns, value);
    const b = this.live(k, windowMs) ?? { count: 0, start: this.now() };
    b.count += 1;
    this.buckets.set(k, b);
    return { allowed: b.count <= max, retryAfter: Math.max(1, Math.ceil((b.start + windowMs - this.now()) / 1000)) };
  }

  /** True when `count` has already reached `max` (does not count anything). */
  blocked(ns: string, value: string, max: number, windowMs: number): { blocked: boolean; retryAfter: number } {
    const b = this.live(this.key(ns, value), windowMs);
    if (!b) return { blocked: false, retryAfter: 0 };
    return { blocked: b.count >= max, retryAfter: Math.max(1, Math.ceil((b.start + windowMs - this.now()) / 1000)) };
  }

  fail(ns: string, value: string, windowMs: number): void {
    const k = this.key(ns, value);
    const b = this.live(k, windowMs) ?? { count: 0, start: this.now() };
    b.count += 1;
    this.buckets.set(k, b);
  }

  reset(ns: string, value: string): void {
    this.buckets.delete(this.key(ns, value));
  }

  private prune(windowMs: number): void {
    if (this.buckets.size < 5000) return;
    for (const [k, b] of this.buckets) if (this.now() - b.start >= windowMs) this.buckets.delete(k);
  }

  /** For tests only: nothing in here may contain a raw value. */
  keysForTest(): string[] {
    return [...this.buckets.keys()];
  }
}

let shared: RateLimiter | undefined;
export function sharedLimiter(): RateLimiter {
  return (shared ??= new RateLimiter());
}
