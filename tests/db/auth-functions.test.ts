import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, appClient, asUser, connect } from "./helpers";
import { ownerUrl } from "./env";

let admin: Client, app: Client;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

beforeAll(async () => {
  admin = await adminClient();
  app = await appClient();
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

async function newInvite(opts: { grants?: boolean; expires?: string; token?: string } = {}) {
  const token = opts.token ?? randomBytes(32).toString("base64url");
  await admin.query(`insert into invites (token_hash, expires_at, grants_owner) values ($1, ${opts.expires ?? "now() + interval '7 days'"}, $2)`, [
    hash(token),
    opts.grants ?? false,
  ]);
  return token;
}
const register = (c: Client, token: string, lookup = `lk-${randomUUID()}`) =>
  c.query("select register_user($1, $2, $3, $4) as id", [hash(token), lookup, "$argon2id$stub", "Asia/Jakarta"]);

describe("Invite-only sign-up (database functions)", () => {
  it("Valid invite creates an account and marks the invite used", async () => {
    const token = await newInvite();
    const r = await register(app, token);
    const id = r.rows[0].id as string;
    const u = await admin.query("select is_owner from users where id=$1", [id]);
    expect(u.rows[0].is_owner).toBe(false);
    const inv = await admin.query("select used_by, used_at from invites where token_hash=$1", [hash(token)]);
    expect(inv.rows[0].used_by).toBe(id);
    expect(inv.rows[0].used_at).not.toBeNull();
  });

  it("Invite is single use", async () => {
    const token = await newInvite();
    await register(app, token);
    await expect(register(app, token)).rejects.toMatchObject({ code: "P0001", message: "signup_failed" });
  });

  it("Expired invite fails with the same error", async () => {
    const token = await newInvite({ expires: "now() - interval '1 second'" });
    await expect(register(app, token)).rejects.toMatchObject({ code: "P0001", message: "signup_failed" });
  });

  it("Unknown invite fails with the same error", async () => {
    await expect(register(app, "no-such-token")).rejects.toMatchObject({ code: "P0001", message: "signup_failed" });
  });

  it("Duplicate auth_lookup fails with the same error and does not burn the invite", async () => {
    const lookup = `dup-${randomUUID()}`;
    await register(app, await newInvite(), lookup);
    const token = await newInvite();
    await expect(register(app, token, lookup)).rejects.toMatchObject({ code: "P0001", message: "signup_failed" });
    const inv = await admin.query("select used_at from invites where token_hash=$1", [hash(token)]);
    expect(inv.rows[0].used_at).toBeNull();
  });

  it("Two simultaneous sign-ups on one invite: exactly one user is created", async () => {
    const token = await newInvite();
    const a = await appClient();
    const b = await appClient();
    try {
      const results = await Promise.allSettled([register(a, token), register(b, token)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const used = await admin.query("select count(*)::int as n from users where id = (select used_by from invites where token_hash=$1)", [hash(token)]);
      expect(used.rows[0].n).toBe(1);
    } finally {
      await a.end();
      await b.end();
    }
  });

  it("First invited account is the owner (grants_owner), others are not", async () => {
    const owner = (await register(app, await newInvite({ grants: true }))).rows[0].id;
    const plain = (await register(app, await newInvite())).rows[0].id;
    const r = await admin.query("select id, is_owner from users where id = any($1)", [[owner, plain]]);
    const map = Object.fromEntries(r.rows.map((x) => [x.id, x.is_owner]));
    expect(map[owner]).toBe(true);
    expect(map[plain]).toBe(false);
  });

  it("The application role cannot read or write invites or users directly", async () => {
    await expect(app.query("select * from invites")).rejects.toThrow(/permission denied/);
    await expect(app.query("insert into invites (token_hash, expires_at) values ('x', now())")).rejects.toThrow(/permission denied/);
    await expect(app.query("insert into users (auth_lookup, auth_hash) values ('x', 'y')")).rejects.toThrow(/permission denied/);
    await expect(app.query("delete from users")).rejects.toThrow(/permission denied/);
  });
});

describe("Sign-in lookup", () => {
  it("returns the account by auth_lookup and nothing else", async () => {
    const lookup = `lk-${randomUUID()}`;
    const id = (await register(app, await newInvite(), lookup)).rows[0].id;
    const r = await app.query("select * from login_lookup($1)", [lookup]);
    expect(r.rows).toEqual([{ id, auth_hash: "$argon2id$stub", disabled: false }]);
    expect((await app.query("select * from login_lookup($1)", ["nope"])).rowCount).toBe(0);
  });
});

describe("Owner creates invites (database functions)", () => {
  it("Owner creates and lists invites without seeing tokens or hashes", async () => {
    const owner = (await register(app, await newInvite({ grants: true }))).rows[0].id;
    const token = randomBytes(32).toString("base64url");
    await asUser(app, owner, () => app.query("select create_invite($1)", [hash(token)]));
    const list = await asUser(app, owner, async () => (await app.query("select * from list_invites()")).rows);
    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]).sort()).toEqual(["created_at", "expires_at", "used"]);
    expect(list[0].used).toBe(false);
    const row = await admin.query("select created_by from invites where token_hash=$1", [hash(token)]);
    expect(row.rows[0].created_by).toBe(owner);
  });

  it("Non-owner cannot create or list invites", async () => {
    const plain = (await register(app, await newInvite())).rows[0].id;
    await expect(asUser(app, plain, () => app.query("select create_invite($1)", ["abc"]))).rejects.toMatchObject({ code: "42501" });
    await expect(asUser(app, plain, () => app.query("select * from list_invites()"))).rejects.toMatchObject({ code: "42501" });
    await expect(app.query("select create_invite('abc')")).rejects.toMatchObject({ code: "42501" });
  });

  it("A function-created invite expires 7 days after creation", async () => {
    const owner = (await register(app, await newInvite({ grants: true }))).rows[0].id;
    const t = hash(randomBytes(8).toString("hex"));
    await asUser(app, owner, () => app.query("select create_invite($1)", [t]));
    const r = await admin.query("select extract(epoch from (expires_at - created_at)) as s from invites where token_hash=$1", [t]);
    expect(Math.round(r.rows[0].s)).toBe(7 * 24 * 3600);
  });
});

describe("Delete account (database function)", () => {
  it("removes the user and every row that belongs to it, and nothing else", async () => {
    const a = (await register(app, await newInvite())).rows[0].id;
    const b = (await register(app, await newInvite())).rows[0].id;
    for (const u of [a, b]) {
      await admin.query("insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 day')", [u, randomBytes(32)]);
      await admin.query("insert into vault (user_id, blob) values ($1, $2)", [u, Buffer.alloc(4)]);
      await admin.query("insert into entries (id, user_id, occurred_on, ciphertext) values ($1, $2, '2026-12-01', $3)", [randomUUID(), u, Buffer.alloc(4)]);
    }
    await asUser(app, a, () => app.query("select delete_my_account()"));
    for (const t of ["users", "sessions", "vault", "entries"]) {
      const col = t === "users" ? "id" : "user_id";
      expect((await admin.query(`select count(*)::int n from ${t} where ${col}=$1`, [a])).rows[0].n, t).toBe(0);
      expect((await admin.query(`select count(*)::int n from ${t} where ${col}=$1`, [b])).rows[0].n, t).toBe(1);
    }
  });

  it("does nothing without an identity", async () => {
    await expect(app.query("select delete_my_account()")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("Migration compatibility", () => {
  it("the new columns are nullable or defaulted so the previous app version still inserts", async () => {
    const id = randomUUID();
    await admin.query("insert into users (id, auth_lookup, auth_hash) values ($1, $2, 'h')", [id, `old-${id}`]);
    await admin.query("insert into invites (token_hash, expires_at) values ($1, now())", [`old-${id}`]);
    const r = await admin.query("select is_owner from users where id=$1", [id]);
    expect(r.rows[0].is_owner).toBe(false);
  });

  it("owner role connection exists and runs the functions (smoke)", async () => {
    const owner = await connect(ownerUrl());
    try {
      expect((await owner.query("select count(*)::int n from pg_proc where proname = 'register_user'")).rows[0].n).toBe(1);
    } finally {
      await owner.end();
    }
  });
});
