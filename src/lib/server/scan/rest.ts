import type { Failure } from "./reader";
import type { Link, Provider } from "./settings";

const REST_MS = 5 * 60_000;
const LONGEST_MS = 24 * 60 * 60_000;
const ACCOUNT_MS = 60 * 60_000;
/** kenari.id's published limit for a new account: 5 requests per minute over all its ":free" models. */
const FREE_PER_MINUTE = 5;

const keyOf = (l: Link) => `${l.provider}=${l.model}`;
const isFree = (l: Link) => l.provider === "kenari" && l.model.endsWith(":free");

/** Which models to leave alone for now. In memory: one server process, and forgetting it at a restart is fine. */
export class Rests {
  private until = new Map<string, number>();
  private providerUntil = new Map<Provider, number>();
  private freeCalls: number[] = [];
  constructor(private now: () => number = Date.now) {}

  ready(l: Link): boolean {
    const t = this.now();
    if ((this.until.get(keyOf(l)) ?? 0) > t || (this.providerUntil.get(l.provider) ?? 0) > t) return false;
    if (!isFree(l)) return true;
    this.freeCalls = this.freeCalls.filter((at) => t - at < 60_000);
    return this.freeCalls.length < FREE_PER_MINUTE;
  }

  /** Time until kenari's free rate allows another call. */
  freeWait(l: Link): number {
    if (!isFree(l)) return 0;
    const t = this.now();
    const recent = this.freeCalls.filter((at) => t - at < 60_000);
    return recent.length < FREE_PER_MINUTE ? 0 : recent[recent.length - FREE_PER_MINUTE] + 60_000 - t;
  }

  called(l: Link): void {
    if (isFree(l)) this.freeCalls.push(this.now());
  }

  failed(l: Link, why: Failure, retryAfter?: number): void {
    const t = this.now();
    if (why === "account") this.providerUntil.set(l.provider, t + ACCOUNT_MS);
    if (why === "rate" || why === "server" || why === "timeout") this.until.set(keyOf(l), t + Math.min(LONGEST_MS, retryAfter ? retryAfter * 1000 : REST_MS));
  }
}
