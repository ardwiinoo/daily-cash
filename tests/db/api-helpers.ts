import { randomUUID } from "node:crypto";
import type pg from "pg";
import { newToken, hashToken } from "@/lib/auth/tokens";
import { deriveAccountKeys, type AccountKeys } from "@/lib/crypto/derive";
import { toB64u } from "@/lib/crypto/encoding";
import { entropyToPhrase, generateEntropy } from "@/lib/crypto/mnemonic";
import * as auth from "@/lib/api/auth-handlers";
import * as data from "@/lib/api/data-handlers";
import * as push from "@/lib/api/push-handlers";

export const ORIGIN = "http://kas.test";

export type CallOpts = { cookie?: string; body?: unknown; origin?: string | null; ip?: string; headers?: Record<string, string> };

export function req(method: string, path: string, o: CallOpts = {}): Request {
  const headers: Record<string, string> = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36", ...o.headers };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.origin !== null && method !== "GET") headers.origin = o.origin ?? ORIGIN;
  if (o.ip) headers["x-forwarded-for"] = `6.6.6.6, ${o.ip}`;
  if (o.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${ORIGIN}${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
}

export async function jsonOf(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

export function cookieFrom(res: Response): string | null {
  const sc = res.headers.get("set-cookie");
  if (!sc) return null;
  const first = sc.split(";")[0];
  return first.endsWith("=") ? null : first;
}

export async function makeInvite(owner: pg.Pool, opts: { expiresInDays?: number } = {}) {
  const token = newToken();
  await owner.query("INSERT INTO invites (token_hash, expires_at) VALUES ($1, now() + $2::interval)", [
    hashToken(token),
    `${opts.expiresInDays ?? 7} days`,
  ]);
  return token;
}

export type TestUser = { userId: string; cookie: string; keys: AccountKeys; phrase: string[]; lookup: string; secret: string; ip: string };

let ipCounter = 10;
export const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

export async function registerUser(owner: pg.Pool, ip = freshIp()): Promise<TestUser> {
  const entropy = generateEntropy();
  const keys = await deriveAccountKeys(entropy);
  const lookup = toB64u(keys.authLookup);
  const secret = toB64u(keys.authSecret);
  const invite = await makeInvite(owner);
  const res = await auth.register(req("POST", "/api/auth/register", { body: { invite, authLookup: lookup, authSecret: secret }, ip }));
  if (res.status !== 201) throw new Error(`register gagal: ${res.status} ${JSON.stringify(await res.json())}`);
  const body = await jsonOf(res);
  return { userId: body.userId as string, cookie: cookieFrom(res)!, keys, phrase: entropyToPhrase(entropy), lookup, secret, ip };
}

export async function loginUser(u: TestUser, ip = u.ip) {
  return auth.login(req("POST", "/api/auth/login", { body: { authLookup: u.lookup, authSecret: u.secret }, ip }));
}

export const api = { auth, data, push };
export { randomUUID };
