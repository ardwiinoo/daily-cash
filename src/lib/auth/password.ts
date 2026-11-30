import { randomBytes, timingSafeEqual } from "node:crypto";
import { argon2idAsync } from "@noble/hashes/argon2.js";
import { fromB64u, toB64u } from "@/lib/crypto/encoding";

// argon2id (pustaka teraudit @noble/hashes) atas auth_secret. auth_secret sudah
// berentropi 128 bit (bukan kata sandi buatan manusia); argon2id tetap dipakai
// agar kebocoran basis data tidak langsung memberi rahasia login.
// Parameter mengikuti baseline OWASP (m=19 MiB, t=2, p=1).

const M_KIB = 19456;
const T = 2;
const P = 1;
const DK_LEN = 32;
const SALT_LEN = 16;

// Batasi argon2 yang berjalan bersamaan agar memori mesin bersama aman.
const MAX_CONCURRENT = 2;
let running = 0;
const waiters: Array<() => void> = [];
async function acquire() {
  if (running < MAX_CONCURRENT) {
    running++;
    return;
  }
  await new Promise<void>((r) => waiters.push(r));
  running++;
}
function release() {
  running--;
  waiters.shift()?.();
}

async function derive(secret: Uint8Array, salt: Uint8Array, m: number, t: number, p: number): Promise<Uint8Array> {
  await acquire();
  try {
    return await argon2idAsync(secret, salt, { t, m, p, dkLen: DK_LEN });
  } finally {
    release();
  }
}

/** Format: $argon2id$v=19$m=19456,t=2,p=1$<salt b64url>$<hash b64url> */
export async function hashSecret(secret: Uint8Array): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const h = await derive(secret, salt, M_KIB, T, P);
  return `$argon2id$v=19$m=${M_KIB},t=${T},p=${P}$${toB64u(salt)}$${toB64u(h)}`;
}

export async function verifySecret(secret: Uint8Array, encoded: string): Promise<boolean> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(encoded);
  if (!m) return false;
  const [mm, tt, pp] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mm > 65536 || tt > 6 || pp > 4) return false; // jangan percaya parameter di luar batas wajar
  const salt = fromB64u(m[4]);
  const expected = fromB64u(m[5]);
  if (!salt || !expected || expected.length !== DK_LEN) return false;
  const got = await derive(secret, salt, mm, tt, pp);
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/** Hash tiruan untuk akun yang tidak ada: pekerjaan sama, hasil selalu salah. */
let dummy: Promise<string> | null = null;
export function dummyHash(): Promise<string> {
  return (dummy ??= hashSecret(randomBytes(32)));
}
