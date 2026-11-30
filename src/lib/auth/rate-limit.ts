// Pembatasan laju di memori proses (satu instance cukup, PRD 6.4).
// Jam bisa disuntik untuk tes.

type Clock = () => number;

export type FailLimiterOptions = {
  /** jumlah kegagalan dalam jendela sebelum diblokir */
  max: number;
  windowMs: number;
  /** blokir pertama; berlipat dua tiap pelanggaran berikutnya */
  baseBlockMs: number;
  maxBlockMs: number;
  /** batas jumlah kunci yang diingat */
  maxKeys?: number;
  now?: Clock;
};

type FailState = { fails: number[]; blockedUntil: number; strikes: number; lastStrikeAt: number };

/** Menghitung percobaan GAGAL per kunci; setelah `max` gagal dalam jendela, kunci diblokir dengan jeda bertambah. */
export class FailLimiter {
  private map = new Map<string, FailState>();
  private now: Clock;
  constructor(private o: FailLimiterOptions) {
    this.now = o.now ?? Date.now;
  }

  check(key: string): { blocked: boolean; retryAfterSec: number } {
    const s = this.map.get(key);
    const t = this.now();
    if (s && s.blockedUntil > t) return { blocked: true, retryAfterSec: Math.ceil((s.blockedUntil - t) / 1000) };
    return { blocked: false, retryAfterSec: 0 };
  }

  fail(key: string): void {
    const t = this.now();
    this.prune(t);
    const s = this.map.get(key) ?? { fails: [], blockedUntil: 0, strikes: 0, lastStrikeAt: 0 };
    s.fails = s.fails.filter((x) => t - x < this.o.windowMs);
    s.fails.push(t);
    if (s.fails.length >= this.o.max) {
      // pelanggaran lama (lebih dari 24 jam) tidak dihitung lagi
      if (t - s.lastStrikeAt > 24 * 3600_000) s.strikes = 0;
      s.strikes++;
      s.lastStrikeAt = t;
      s.blockedUntil = t + Math.min(this.o.baseBlockMs * 2 ** (s.strikes - 1), this.o.maxBlockMs);
      s.fails = [];
    }
    this.map.set(key, s);
  }

  reset(key: string): void {
    const s = this.map.get(key);
    if (s && s.blockedUntil <= this.now()) this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  private prune(t: number) {
    const cap = this.o.maxKeys ?? 10_000;
    if (this.map.size < cap) return;
    for (const [k, s] of this.map) {
      if (s.blockedUntil <= t && s.fails.every((x) => t - x >= this.o.windowMs)) this.map.delete(k);
    }
    // masih penuh: buang yang tertua
    while (this.map.size >= cap) this.map.delete(this.map.keys().next().value as string);
  }
}

/** Menghitung SEMUA percobaan per kunci dalam jendela tetap (daftar/klaim). */
export class CountLimiter {
  private map = new Map<string, number[]>();
  private now: Clock;
  constructor(private o: { max: number; windowMs: number; maxKeys?: number; now?: Clock }) {
    this.now = o.now ?? Date.now;
  }

  /** true bila percobaan ini diizinkan (dan dicatat). */
  hit(key: string): boolean {
    const t = this.now();
    const arr = (this.map.get(key) ?? []).filter((x) => t - x < this.o.windowMs);
    if (arr.length >= this.o.max) {
      this.map.set(key, arr);
      return false;
    }
    arr.push(t);
    if (this.map.size >= (this.o.maxKeys ?? 10_000) && !this.map.has(key)) {
      this.map.delete(this.map.keys().next().value as string);
    }
    this.map.set(key, arr);
    return true;
  }

  clear(): void {
    this.map.clear();
  }
}

// ---- Instans untuk aplikasi (PRD 6.4) ----
const MIN = 60_000;
/** login: 5 gagal per 15 menit, per auth_lookup dan per IP; jeda mulai 15 menit, berlipat dua */
export const loginByLookup = new FailLimiter({ max: 5, windowMs: 15 * MIN, baseBlockMs: 15 * MIN, maxBlockMs: 24 * 60 * MIN });
export const loginByIp = new FailLimiter({ max: 5, windowMs: 15 * MIN, baseBlockMs: 15 * MIN, maxBlockMs: 24 * 60 * MIN });
/** daftar dan klaim: lebih ketat, 10 per jam per IP */
export const registerByIp = new CountLimiter({ max: 10, windowMs: 60 * MIN });

export function resetRateLimits() {
  loginByLookup.clear();
  loginByIp.clear();
  registerByIp.clear();
}
