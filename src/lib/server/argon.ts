import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * argon2id over auth_secret. 19 MiB memory, 2 passes, 1 lane (the OWASP minimum) and at most 2
 * hashes in flight, so peak extra memory stays near 38 MiB inside a ~320 MB container.
 * The parameters live in the PHC string, so they can be raised later and old hashes upgraded.
 */
export const PARAMS = { m: 19456, t: 2, p: 1 } as const;
const TAG = 32;
const SALT = 16;
const MAX_INFLIGHT = 2;

let inflight = 0;
const waiting: Array<() => void> = [];

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (inflight >= MAX_INFLIGHT) await new Promise<void>((r) => waiting.push(r));
  inflight += 1;
  try {
    return await fn();
  } finally {
    inflight -= 1;
    waiting.shift()?.();
  }
}

function run(message: string, salt: Buffer, p: { m: number; t: number; p: number }, tag: number): Promise<Buffer> {
  return slot(
    () =>
      new Promise<Buffer>((resolve, reject) =>
        argon2("argon2id", { message, nonce: salt, memory: p.m, passes: p.t, parallelism: p.p, tagLength: tag }, (err, key) =>
          err ? reject(err) : resolve(Buffer.from(key)),
        ),
      ),
  );
}

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");
const unb64 = (s: string) => Buffer.from(s, "base64");

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(SALT);
  const key = await run(secret, salt, PARAMS, TAG);
  return `$argon2id$v=19$m=${PARAMS.m},t=${PARAMS.t},p=${PARAMS.p}$${b64(salt)}$${b64(key)}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export function parseHash(phc: string): { m: number; t: number; p: number; salt: Buffer; key: Buffer } | null {
  const mt = PHC.exec(phc);
  if (!mt) return null;
  const m = Number(mt[1]);
  const t = Number(mt[2]);
  const p = Number(mt[3]);
  // Bounds guard against a corrupted row asking for gigabytes.
  if (m < 8 || m > 262144 || t < 1 || t > 10 || p < 1 || p > 4) return null;
  const salt = unb64(mt[4]);
  const key = unb64(mt[5]);
  if (salt.length < 8 || key.length < 16) return null;
  return { m, t, p, salt, key };
}

export async function verifySecret(secret: string, phc: string): Promise<boolean> {
  const h = parseHash(phc);
  if (!h) return false;
  const got = await run(secret, h.salt, h, h.key.length);
  return got.length === h.key.length && timingSafeEqual(got, h.key);
}

let dummy: Promise<string> | undefined;
/** A real hash of a throwaway value, so unknown accounts cost the same as wrong secrets. */
export function dummyHash(): Promise<string> {
  return (dummy ??= hashSecret(randomBytes(16).toString("hex")));
}

/** True when the stored hash uses weaker parameters than the current ones. */
export function needsRehash(phc: string): boolean {
  const h = parseHash(phc);
  return !h || h.m < PARAMS.m || h.t < PARAMS.t || h.p < PARAMS.p;
}
