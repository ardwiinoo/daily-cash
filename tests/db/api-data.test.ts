import { randomBytes } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteData, deleteAccount } from "@/lib/api/account";
import { listSessions, login, logout, logoutAll, register, revokeSession, session } from "@/lib/api/auth";
import { deleteEntry, listEntries, putEntry } from "@/lib/api/entries";
import { createInvite, listInvites } from "@/lib/api/invites";
import { getReminders, putReminders, subscribePush, testPush, unsubscribePush } from "@/lib/api/reminders";
import { getVault, putVault } from "@/lib/api/vault";
import { getScanQuota, postScan } from "@/lib/api/scan";
import { adminClient } from "./helpers";
import { FAKE_ENVELOPE, makeCtx, newEntryId, request, run, signUp, type Account, type Ctx } from "./api-helpers";

let admin: Client;
let ctx: Ctx;
let A: Account, B: Account;
beforeAll(async () => {
  admin = await adminClient();
  ctx = makeCtx();
  A = await signUp(ctx, admin, register);
  B = await signUp(ctx, admin, register);
});
afterAll(async () => {
  await ctx.end();
  await admin.end();
});

const putVaultAs = (acct: Account, body: unknown) => run(ctx, "v", putVault, request("PUT", "/api/vault", { cookie: acct.cookie, body }));
const putEntryAs = (acct: Account, id: string, body: unknown) => run(ctx, "e", (r, d) => putEntry(r, d, id), request("PUT", `/api/entries/${id}`, { cookie: acct.cookie, body }));
const entryBody = (date = "2026-12-20", n = 40) => ({ occurred_on: date, ciphertext: FAKE_ENVELOPE(n), key_version: 1 });
const listAs = (acct: Account, qs = "") => run(ctx, "l", listEntries, request("GET", `/api/entries${qs}`, { cookie: acct.cookie }));

describe("Vault read and write with optimistic concurrency", () => {
  it("Missing vault: 404 for a new user", async () => {
    const c = await signUp(ctx, admin, register);
    const res = await run(ctx, "v", getVault, request("GET", "/api/vault", { cookie: c.cookie }));
    expect(res.status).toBe(404);
  });

  it("First write, then update with the right expected_version", async () => {
    const c = await signUp(ctx, admin, register);
    const first = await putVaultAs(c, { expected_version: 0, blob: FAKE_ENVELOPE(100) });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ version: 1 });
    const blob = FAKE_ENVELOPE(60);
    const upd = await putVaultAs(c, { expected_version: 1, blob });
    expect(await upd.json()).toEqual({ version: 2 });
    const got = await (await run(ctx, "v", getVault, request("GET", "/api/vault", { cookie: c.cookie }))).json();
    expect(got.version).toBe(2);
    expect(got.blob).toBe(blob);
  });

  it("Concurrent writers: one wins, the other gets 409 with the current version", async () => {
    const c = await signUp(ctx, admin, register);
    await putVaultAs(c, { expected_version: 0, blob: FAKE_ENVELOPE() });
    await putVaultAs(c, { expected_version: 1, blob: FAKE_ENVELOPE() });
    await putVaultAs(c, { expected_version: 2, blob: FAKE_ENVELOPE() }); // version 3
    const winner = FAKE_ENVELOPE(50);
    const loser = FAKE_ENVELOPE(51);
    const [r1, r2] = await Promise.all([putVaultAs(c, { expected_version: 3, blob: winner }), putVaultAs(c, { expected_version: 3, blob: loser })]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const conflict = r1.status === 409 ? r1 : r2;
    expect(await conflict.json()).toEqual({ error: "version_conflict", version: 4 });
    const stored = (await admin.query("select blob from vault where user_id=$1", [c.userId])).rows[0].blob as Buffer;
    expect(stored.toString("base64")).toBe(r1.status === 200 ? winner : loser);
  });

  it("A first write when a vault already exists conflicts instead of overwriting", async () => {
    const c = await signUp(ctx, admin, register);
    await putVaultAs(c, { expected_version: 0, blob: FAKE_ENVELOPE() });
    const res = await putVaultAs(c, { expected_version: 0, blob: FAKE_ENVELOPE() });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "version_conflict", version: 1 });
  });

  it("Vault size limit: 65,537 bytes is 413, exactly 65,536 is accepted", async () => {
    const c = await signUp(ctx, admin, register);
    const over = await putVaultAs(c, { expected_version: 0, blob: randomBytes(65537).toString("base64") });
    expect(over.status).toBe(413);
    expect((await admin.query("select count(*)::int n from vault where user_id=$1", [c.userId])).rows[0].n).toBe(0);
    const edge = await putVaultAs(c, { expected_version: 0, blob: randomBytes(65536).toString("base64") });
    expect(edge.status).toBe(200);
  });

  it("rejects bad shapes", async () => {
    for (const body of [{}, { expected_version: -1, blob: FAKE_ENVELOPE() }, { expected_version: 0, blob: "%%%" }, { expected_version: 0, blob: FAKE_ENVELOPE(5) }]) {
      expect((await putVaultAs(A, body)).status).toBe(400);
    }
  });
});

describe("Entries upsert is idempotent", () => {
  it("Same id twice gives one row; first 201 then 200", async () => {
    const id = newEntryId();
    const first = await putEntryAs(A, id, entryBody());
    const second = await putEntryAs(A, id, entryBody());
    expect([first.status, second.status]).toEqual([201, 200]);
    expect((await admin.query("select count(*)::int n from entries where id=$1", [id])).rows[0].n).toBe(1);
  });

  it("Replace keeps the id and user and moves updated_at forward", async () => {
    const id = newEntryId();
    await putEntryAs(A, id, entryBody("2026-12-01"));
    const before = (await admin.query("select updated_at from entries where id=$1", [id])).rows[0].updated_at;
    const ct = FAKE_ENVELOPE(80);
    await new Promise((r) => setTimeout(r, 10));
    await putEntryAs(A, id, { occurred_on: "2026-12-02", ciphertext: ct, key_version: 1 });
    const row = (await admin.query("select user_id, occurred_on::text d, ciphertext, updated_at from entries where id=$1", [id])).rows[0];
    expect(row.user_id).toBe(A.userId);
    expect(row.d).toBe("2026-12-02");
    expect((row.ciphertext as Buffer).toString("base64")).toBe(ct);
    expect(row.updated_at.getTime()).toBeGreaterThan(before.getTime());
  });

  it("Ciphertext size limit: 4,097 bytes is 413, exactly 4,096 is accepted", async () => {
    expect((await putEntryAs(A, newEntryId(), entryBody("2026-12-20", 4097))).status).toBe(413);
    expect((await putEntryAs(A, newEntryId(), entryBody("2026-12-20", 4096))).status).toBe(201);
  });

  it("Malformed id: not-a-uuid, uppercase, version digit 0 or 9", async () => {
    const good = newEntryId();
    const variants = ["not-a-uuid", good.toUpperCase() === good ? good + "x" : good.toUpperCase(), `${good.slice(0, 14)}0${good.slice(15)}`, `${good.slice(0, 14)}9${good.slice(15)}`];
    for (const id of variants) {
      const res = await putEntryAs(A, id, entryBody());
      expect(res.status, id).toBe(400);
    }
  });

  it("accepts any UUID version 1 to 8", async () => {
    for (const ver of "12345678") {
      const base = newEntryId();
      const id = `${base.slice(0, 14)}${ver}${base.slice(15)}`;
      expect((await putEntryAs(A, id, entryBody())).status, id).toBe(201);
    }
  });

  it("Impossible date: 2026-02-30 and out-of-range years are 400", async () => {
    for (const d of ["2026-02-30", "1999-12-31", "2101-01-01", "2026-13-01", "20261201"]) {
      expect((await putEntryAs(A, newEntryId(), entryBody(d))).status, d).toBe(400);
    }
    expect((await putEntryAs(A, newEntryId(), entryBody("2028-02-29"))).status).toBe(201);
  });

  it("Id belongs to another user: 409 conflict and the original row is unchanged", async () => {
    const id = newEntryId();
    const ct = FAKE_ENVELOPE(60);
    await putEntryAs(A, id, { occurred_on: "2026-12-03", ciphertext: ct, key_version: 1 });
    const res = await putEntryAs(B, id, entryBody("2026-12-09"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "conflict" });
    const row = (await admin.query("select user_id, ciphertext from entries where id=$1", [id])).rows[0];
    expect(row.user_id).toBe(A.userId);
    expect((row.ciphertext as Buffer).toString("base64")).toBe(ct);
  });
});

describe("Entries list and delete", () => {
  it("Range filter returns exactly the entries in range, in date order", async () => {
    const c = await signUp(ctx, admin, register);
    for (const d of ["2027-01-02", "2026-12-15", "2026-12-01"]) await putEntryAs(c, newEntryId(), entryBody(d));
    const res = await listAs(c, "?from=2026-12-01&to=2026-12-31");
    const { items } = await res.json();
    expect(items.map((i: { occurred_on: string }) => i.occurred_on)).toEqual(["2026-12-01", "2026-12-15"]);
    expect(Object.keys(items[0]).sort()).toEqual(["ciphertext", "id", "key_version", "occurred_on", "updated_at"]);
  });

  it("Paging: 450 entries come as 200, 200, 50 with no repeats and no gaps", async () => {
    const c = await signUp(ctx, admin, register);
    const ids = new Set<string>();
    for (let i = 0; i < 450; i++) {
      const id = newEntryId();
      ids.add(id);
      await admin.query("insert into entries (id, user_id, occurred_on, ciphertext) values ($1,$2,$3,$4)", [id, c.userId, `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`, Buffer.alloc(40)]);
    }
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor = "";
    for (;;) {
      const page = await (await listAs(c, `?limit=200${cursor ? `&cursor=${cursor}` : ""}`)).json();
      sizes.push(page.items.length);
      for (const i of page.items) seen.push(i.id);
      if (!page.next_cursor) break;
      cursor = page.next_cursor;
    }
    expect(sizes).toEqual([200, 200, 50]);
    expect(new Set(seen).size).toBe(450);
    expect([...ids].every((i) => seen.includes(i))).toBe(true);
  });

  it("Limit above maximum returns at most 500", async () => {
    const c = await signUp(ctx, admin, register);
    await admin.query("insert into entries (id, user_id, occurred_on, ciphertext) select gen_random_uuid(), $1, '2026-12-01', '\\x00'::bytea from generate_series(1, 520)", [c.userId]);
    const { items } = await (await listAs(c, "?limit=5000")).json();
    expect(items).toHaveLength(500);
  });

  it("rejects a bad date filter and a bad cursor", async () => {
    expect((await listAs(A, "?from=nope")).status).toBe(400);
    expect((await listAs(A, "?cursor=zzz")).status).toBe(400);
  });

  it("Delete is idempotent", async () => {
    const id = newEntryId();
    await putEntryAs(A, id, entryBody());
    const del = () => run(ctx, "d", (r, d) => deleteEntry(r, d, id), request("DELETE", `/api/entries/${id}`, { cookie: A.cookie }));
    expect((await del()).status).toBe(204);
    expect((await del()).status).toBe(204);
    expect((await admin.query("select count(*)::int n from entries where id=$1", [id])).rows[0].n).toBe(0);
  });

  it("Cannot delete another user's entry: 204 and theirs still exists", async () => {
    const id = newEntryId();
    await putEntryAs(A, id, entryBody());
    const res = await run(ctx, "d", (r, d) => deleteEntry(r, d, id), request("DELETE", `/api/entries/${id}`, { cookie: B.cookie }));
    expect(res.status).toBe(204);
    expect((await admin.query("select count(*)::int n from entries where id=$1", [id])).rows[0].n).toBe(1);
  });
});

describe("Entry count limit", () => {
  it("At the limit a new id is 409 limit_reached and a replace still works", async () => {
    const c = await signUp(ctx, admin, register);
    await admin.query("insert into entries (id, user_id, occurred_on, ciphertext) select gen_random_uuid(), $1, '2026-12-01', '\\x00'::bytea from generate_series(1, 50000)", [c.userId]);
    const fresh = await putEntryAs(c, newEntryId(), entryBody());
    expect(fresh.status).toBe(409);
    expect(await fresh.json()).toEqual({ error: "limit_reached" });
    expect((await admin.query("select count(*)::int n from entries where user_id=$1", [c.userId])).rows[0].n).toBe(50000);
    const existing = (await admin.query("select id from entries where user_id=$1 limit 1", [c.userId])).rows[0].id;
    // gen_random_uuid() is version 4 with the RFC variant, so it is a valid entry id
    expect((await putEntryAs(c, existing, entryBody())).status).toBe(200);
  }, 60000);
});

describe("Cross-user isolation on every data route", () => {
  it("Reads are isolated: A sees only A's vault and entries", async () => {
    const x = await signUp(ctx, admin, register);
    const y = await signUp(ctx, admin, register);
    const xe = newEntryId();
    const ye = newEntryId();
    await putEntryAs(x, xe, entryBody());
    await putEntryAs(y, ye, entryBody());
    await putVaultAs(x, { expected_version: 0, blob: FAKE_ENVELOPE(50) });
    await putVaultAs(y, { expected_version: 0, blob: FAKE_ENVELOPE(70) });
    const list = await (await listAs(x)).json();
    expect(list.items.map((i: { id: string }) => i.id)).toEqual([xe]);
    const vault = await (await run(ctx, "v", getVault, request("GET", "/api/vault", { cookie: x.cookie }))).json();
    const stored = (await admin.query("select blob from vault where user_id=$1", [x.userId])).rows[0].blob as Buffer;
    expect(vault.blob).toBe(stored.toString("base64"));
  });

  it("Client-supplied identity is ignored: ?userId and a user_id field change nothing", async () => {
    const x = await signUp(ctx, admin, register);
    const y = await signUp(ctx, admin, register);
    const id = newEntryId();
    const res = await run(ctx, "e", (r, d) => putEntry(r, d, id), request("PUT", `/api/entries/${id}?userId=${y.userId}&userCode=${y.userId}`, { cookie: x.cookie, body: { ...entryBody(), user_id: y.userId } }));
    expect(res.status).toBe(201);
    const row = (await admin.query("select user_id from entries where id=$1", [id])).rows[0];
    expect(row.user_id).toBe(x.userId);
    const list = await (await listAs(x, `?userId=${y.userId}`)).json();
    expect(list.items).toHaveLength(1);
    expect((await admin.query("select count(*)::int n from entries where user_id=$1", [y.userId])).rows[0].n).toBe(0);
  });

  it("Reused connection: a request with no session sees no rows and is answered 401 before any query", async () => {
    const single = makeCtx();
    single.pool.options.max = 1;
    try {
      const x = await signUp(single, admin, register);
      await run(single, "e", (r, d) => putEntry(r, d, newEntryId()), request("PUT", "/api/entries/" + newEntryId(), { cookie: x.cookie, body: entryBody() }));
      const res = await run(single, "l", listEntries, request("GET", "/api/entries"));
      expect(res.status).toBe(401);
      const raw = await single.pool.query("select count(*)::int n from entries");
      expect(raw.rows[0].n).toBe(0); // the pooled connection carries no identity
    } finally {
      await single.end();
    }
  });
});

describe("Identity only from the cookie", () => {
  const routes: Array<[string, string, (a: Account) => Promise<Response>]> = [
    ["GET /api/auth/session", "auth/session", () => run(ctx, "x", session, request("GET", "/api/auth/session"))],
    ["POST /api/auth/logout", "auth/logout", () => run(ctx, "x", logout, request("POST", "/api/auth/logout"))],
    ["POST /api/auth/logout-all", "auth/logout-all", () => run(ctx, "x", logoutAll, request("POST", "/api/auth/logout-all"))],
    ["GET /api/sessions", "sessions", () => run(ctx, "x", listSessions, request("GET", "/api/sessions"))],
    ["DELETE /api/sessions/[id]", "sessions/[id]", () => run(ctx, "x", (r, d) => revokeSession(r, d, newEntryId()), request("DELETE", "/api/sessions/x"))],
    ["POST /api/invites", "invites", () => run(ctx, "x", createInvite, request("POST", "/api/invites", { body: {} }))],
    ["GET /api/invites", "invites", () => run(ctx, "x", listInvites, request("GET", "/api/invites"))],
    ["GET /api/vault", "vault", () => run(ctx, "x", getVault, request("GET", "/api/vault"))],
    ["PUT /api/vault", "vault", () => putVault2()],
    ["GET /api/entries", "entries", () => run(ctx, "x", listEntries, request("GET", "/api/entries"))],
    ["PUT /api/entries/[id]", "entries/[id]", () => run(ctx, "x", (r, d) => putEntry(r, d, newEntryId()), request("PUT", "/api/entries/x", { body: entryBody() }))],
    ["DELETE /api/entries/[id]", "entries/[id]", () => run(ctx, "x", (r, d) => deleteEntry(r, d, newEntryId()), request("DELETE", "/api/entries/x"))],
    ["GET /api/reminders", "reminders", () => run(ctx, "x", getReminders, request("GET", "/api/reminders"))],
    ["PUT /api/reminders", "reminders", () => run(ctx, "x", putReminders, request("PUT", "/api/reminders", { body: { enabled: true, time: "20:00", days: 127, tz: "Asia/Jakarta" } }))],
    ["POST /api/push", "push", () => run(ctx, "x", subscribePush, request("POST", "/api/push", { body: {} }))],
    ["DELETE /api/push", "push", () => run(ctx, "x", unsubscribePush, request("DELETE", "/api/push", { body: { endpoint: "https://fcm.googleapis.com/x" } }))],
    ["POST /api/push/test", "push/test", () => run(ctx, "x", testPush, request("POST", "/api/push/test"))],
    ["POST /api/scan", "scan", () => run(ctx, "x", postScan, request("POST", "/api/scan", { raw: "x", type: "image/jpeg" }))],
    ["GET /api/scan/quota", "scan/quota", () => run(ctx, "x", getScanQuota, request("GET", "/api/scan/quota"))],
    ["DELETE /api/data", "data", () => run(ctx, "x", deleteData, request("DELETE", "/api/data", { body: { confirm: "HAPUS" } }))],
    ["DELETE /api/account", "account", () => run(ctx, "x", deleteAccount, request("DELETE", "/api/account", { body: { confirm: "HAPUS" } }))],
  ];
  const putVault2 = () => run(ctx, "x", putVault, request("PUT", "/api/vault", { body: { expected_version: 0, blob: FAKE_ENVELOPE() } }));

  it("No cookie: every non-public route answers 401 unauthorized and touches no row", async () => {
    const before = (await admin.query("select (select count(*) from users) u, (select count(*) from entries) e, (select count(*) from vault) v")).rows[0];
    for (const [name, , call] of routes) {
      const res = await call(A);
      expect(res.status, name).toBe(401);
      expect(await res.json(), name).toEqual({ error: "unauthorized" });
    }
    const after = (await admin.query("select (select count(*) from users) u, (select count(*) from entries) e, (select count(*) from vault) v")).rows[0];
    expect(after).toEqual(before);
  });

  it("Every route is in the IDOR test: routes under src/app/api minus the public ones", () => {
    const found: string[] = [];
    const walk = (dir: string, rel: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, rel ? `${rel}/${name}` : name);
        else if (name === "route.ts") found.push(rel);
      }
    };
    walk("src/app/api", "");
    const covered = new Set(routes.map(([, dir]) => dir));
    const PUBLIC = new Set(["healthz", "auth/register", "auth/login", "auth/invite-check"]);
    const missing = found.filter((f) => !PUBLIC.has(f) && !covered.has(f));
    expect(missing).toEqual([]);
  });
});

describe("No readable data on the server", () => {
  it("Database holds no plaintext after the full flow, and logs carry no content", async () => {
    const canaryNote = "rahasia-uji-123";
    const canaryAmt = 98765;
    const c = await signUp(ctx, admin, register);
    // Encrypt like the client does, so the server only ever receives a real envelope.
    const { entryAad, vaultAad } = await import("@/lib/crypto/aad");
    const { importEncKey, sealJson } = await import("@/lib/crypto/envelope");
    const { deriveKeys } = await import("@/lib/crypto/keys");
    const key = await importEncKey(deriveKeys(new Uint8Array(16)).encKey);
    const id = newEntryId();
    const env = await sealJson(key, { v: 1, amt: canaryAmt, type: "out", cat: "makan", note: canaryNote, ts: "2026-12-20T05:00:00.000Z" }, entryAad(c.userId, id, 1, 1));
    const venv = await sealJson(key, { v: 1, name: canaryNote, subs: [{ name: canaryNote, amt: canaryAmt }] }, vaultAad(c.userId, 1, 1));
    await putEntryAs(c, id, { occurred_on: "2026-12-20", ciphertext: Buffer.from(env).toString("base64"), key_version: 1 });
    await putVaultAs(c, { expected_version: 0, blob: Buffer.from(venv).toString("base64") });
    await run(ctx, "lo", logout, request("POST", "/api/auth/logout", { cookie: c.cookie }));
    await run(ctx, "l", login, request("POST", "/api/auth/login", { body: { auth_lookup: c.lookup, auth_secret: c.secret }, ip: "10.9.9.9" }));

    const needles = [canaryNote, String(canaryAmt), '"amt"', "makan"];
    for (const t of ["users", "sessions", "vault", "entries", "invites", "reminders", "push_subscriptions"]) {
      for (const row of (await admin.query(`select * from ${t}`)).rows) {
        for (const [col, val] of Object.entries(row)) {
          const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
          // ids and hashes are hex, so a short digit string can appear there by chance; only binary columns carry user content.
          for (const n of needles) {
            if (n === String(canaryAmt) && !Buffer.isBuffer(val)) continue;
            expect(bytes.includes(Buffer.from(n)), `${t}.${col} contains ${n}`).toBe(false);
          }
        }
      }
    }
    const logs = ctx.logs.join("\n");
    for (const secret of [c.lookup, c.secret, canaryNote, c.cookie.split("=")[1], "10.9.9.9"]) expect(logs).not.toContain(secret);
    for (const line of ctx.logs) expect(JSON.parse(line)).toEqual({ ev: expect.stringMatching(/^[a-z_.]+$/), status: expect.any(Number), ms: expect.any(Number) });
  });

  it("Database error does not leak: 500 server_error with no SQL or connection text", async () => {
    const broken = makeCtx();
    const x = await signUp(broken, admin, register);
    await broken.pool.end();
    const res = await run(broken, "e", listEntries, request("GET", "/api/entries", { cookie: x.cookie }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server_error" });
  });

  it("Oversized body is 413 and wrong content type is 415 through a real handler", async () => {
    const big = await run(ctx, "v", putVault, request("PUT", "/api/vault", { cookie: A.cookie, raw: JSON.stringify({ blob: "a".repeat(200 * 1024) }) }));
    expect(big.status).toBe(413);
    const wrongType = await run(ctx, "v", putVault, request("PUT", "/api/vault", { cookie: A.cookie, raw: "x", type: "text/plain" }));
    expect(wrongType.status).toBe(415);
  });
});
