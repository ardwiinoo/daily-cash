import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { Client } from "pg";
import { handle, type Deps } from "@/lib/api/common";
import { RateLimiter } from "@/lib/server/rate-limit";
import { appUrl } from "./env";

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const b64u = (n = 32) => randomBytes(n).toString("base64url");

export type Ctx = { deps: Deps; logs: string[]; pool: Pool; end: () => Promise<void> };

export function makeCtx(over: Partial<Deps> = {}): Ctx {
  const logs: string[] = [];
  const pool = new Pool({ connectionString: appUrl(), max: 4 });
  const deps: Deps = { pool, limiter: new RateLimiter(), now: () => new Date(), production: false, log: (l) => logs.push(l), ...over };
  return { deps, logs, pool, end: () => pool.end() };
}

type Opts = { body?: unknown; cookie?: string; origin?: string | null; ip?: string; raw?: string; type?: string; headers?: Record<string, string> };

export function request(method: string, path: string, o: Opts = {}): Request {
  const headers: Record<string, string> = { host: "kas.test", "x-forwarded-for": o.ip ?? "10.0.0.1", ...o.headers };
  if (o.origin !== null) headers.origin = o.origin ?? "http://kas.test";
  if (o.cookie) headers.cookie = o.cookie;
  let body: string | undefined;
  if (o.raw !== undefined) {
    body = o.raw;
    headers["content-type"] = o.type ?? "application/json";
  } else if (o.body !== undefined) {
    body = JSON.stringify(o.body);
    headers["content-type"] = o.type ?? "application/json";
  }
  return new Request(`http://kas.test${path}`, { method, headers, body });
}

export const run = (ctx: Ctx, name: string, fn: Parameters<typeof handle>[1], req: Request) => handle(name, fn, () => ctx.deps)(req);

export function cookieFrom(res: Response): string {
  const sc = res.headers.get("set-cookie") ?? "";
  return sc.split(";")[0];
}

export async function addInvite(admin: Client, opts: { grants?: boolean; expires?: string } = {}): Promise<string> {
  const token = b64u();
  await admin.query(`insert into invites (token_hash, expires_at, grants_owner) values ($1, ${opts.expires ?? "now() + interval '7 days'"}, $2)`, [
    sha(token),
    opts.grants ?? false,
  ]);
  return token;
}

export type Account = { userId: string; cookie: string; lookup: string; secret: string };

export async function signUp(ctx: Ctx, admin: Client, register: Parameters<typeof handle>[1], opts: { grants?: boolean; ip?: string } = {}): Promise<Account> {
  const lookup = b64u();
  const secret = b64u();
  const invite = await addInvite(admin, { grants: opts.grants });
  const res = await run(ctx, "auth.register", register, request("POST", "/api/auth/register", { body: { invite, auth_lookup: lookup, auth_secret: secret }, ip: opts.ip ?? `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }));
  if (res.status !== 201) throw new Error(`sign-up failed with ${res.status}`);
  const json = await res.json();
  return { userId: json.user_id, cookie: cookieFrom(res), lookup, secret };
}

export const FAKE_ENVELOPE = (n = 40) => randomBytes(n).toString("base64");
export const newEntryId = () => {
  // version 8, RFC 4122 variant, like a deterministic subscription entry id
  const h = randomBytes(16);
  h[6] = (h[6] & 0x0f) | 0x80;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};
export { randomUUID };
