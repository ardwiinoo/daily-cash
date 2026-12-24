import type { Client } from "pg";
import { deleteAccount, deleteData } from "@/lib/api/account";
import { register } from "@/lib/api/auth";
import { deleteEntry, listEntries, putEntry } from "@/lib/api/entries";
import { getVault, putVault } from "@/lib/api/vault";
import { toResult } from "@/lib/client/api";
import type { Ctx as ClientCtx, Http } from "@/lib/client/ctx";
import { importEncKey } from "@/lib/crypto/envelope";
import { makeCtx, request, run, signUp, type Account, type Ctx } from "./api-helpers";

export type Device = { client: ClientCtx; account: Account; sent: { method: string; path: string; body: unknown }[]; offline: { on: boolean } };

/** One simulated device: the client layers talk to the real handlers over the real database. */
export function makeDevice(server: Ctx, account: Account, key: CryptoKey): Device {
  const sent: Device["sent"] = [];
  const offline = { on: false };
  const http: Http = async (method, path, body) => {
    if (offline.on) return { ok: false, status: 0, error: "network" };
    sent.push({ method, path, body });
    const url = new URL(path, "http://kas.test");
    const req = request(method, path, { cookie: account.cookie, body });
    let res: Response;
    const p = url.pathname;
    if (p === "/api/vault") res = await run(server, "vault", method === "GET" ? getVault : putVault, req);
    else if (p === "/api/entries") res = await run(server, "entries.list", listEntries, req);
    else if (p.startsWith("/api/entries/")) {
      const id = p.slice("/api/entries/".length);
      res = await run(server, "entry", (r, d) => (method === "PUT" ? putEntry(r, d, id) : deleteEntry(r, d, id)), req);
    } else if (p === "/api/data") res = await run(server, "data", deleteData, req);
    else if (p === "/api/account") res = await run(server, "account", deleteAccount, req);
    else throw new Error(`unrouted ${method} ${p}`);
    return toResult(res);
  };
  return { client: { http, key, userId: account.userId }, account, sent, offline };
}

export async function newKey(): Promise<CryptoKey> {
  return importEncKey(crypto.getRandomValues(new Uint8Array(32)));
}

/** A fresh account and its first device. `second` adds another device with the same key (same phrase). */
export async function newAccount(server: Ctx, admin: Client) {
  const account = await signUp(server, admin, register);
  const key = await newKey();
  const first = makeDevice(server, account, key);
  const second = () => makeDevice(server, account, key);
  return { account, key, first, second };
}

export { makeCtx };
