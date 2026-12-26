import type { Client } from "pg";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { register } from "@/lib/api/auth";
import { deleteAccount, deleteData } from "@/lib/api/account";
import { getScanQuota, postScan } from "@/lib/api/scan";
import { withUser } from "@/lib/db";
import { Scanner } from "@/lib/server/scan/service";
import { scanSettings } from "@/lib/server/scan/settings";
import { appUrl } from "./env";
import { makeCtx, request, run, signUp, type Account, type Ctx } from "./api-helpers";
import { adminClient, appClient, asUser, seedUser } from "./helpers";

let admin: Client, app: Client, pool: Pool;
const NOON = new Date("2026-12-26T05:00:00Z");

beforeAll(async () => {
  admin = await adminClient();
  app = await appClient();
  pool = new Pool({ connectionString: appUrl(), max: 10 });
});
afterAll(async () => {
  await pool.end();
  await app.end();
  await admin.end();
});
beforeEach(() => admin.query("truncate scan_usage_day, scan_usage_user"));

const take = (user: string, now = NOON, cap = 25, mine = 3) =>
  withUser(user, async (q) => (await q.query("select o_result r, o_day::text d, o_used u, o_user_used m from scan_take($1,$2,$3)", [now, cap, mine])).rows[0], pool);
const refund = (user: string, day: string) => withUser(user, (q) => q.query("select scan_refund($1::date)", [day]), pool);
const total = async (day = "2026-12-26") => (await admin.query("select used from scan_usage_day where day=$1", [day])).rows[0]?.used ?? 0;
const mine = async (user: string, day = "2026-12-26") => (await admin.query("select used from scan_usage_user where user_id=$1 and day=$2", [user, day])).rows[0]?.used ?? 0;

describe("Shared and per-user daily limits", () => {
  it("Concurrent requests: 50 users at once with a cap of 25 give exactly 25", async () => {
    const users: string[] = [];
    for (let i = 0; i < 50; i++) users.push(await seedUser(admin));
    const r = await Promise.all(users.map((u) => take(u)));
    expect(r.filter((x) => x.r === "ok")).toHaveLength(25);
    expect(r.filter((x) => x.r === "global")).toHaveLength(25);
    expect(await total()).toBe(25);
    expect((await admin.query("select sum(used)::int n from scan_usage_user")).rows[0].n).toBe(25);
  });

  it("One user, many requests: exactly 3, and both counts are 3", async () => {
    const u = await seedUser(admin);
    const r = await Promise.all(Array.from({ length: 10 }, () => take(u)));
    expect(r.filter((x) => x.r === "ok")).toHaveLength(3);
    expect(r.filter((x) => x.r === "user")).toHaveLength(7);
    expect([await total(), await mine(u)]).toEqual([3, 3]);
  });

  it("the shared limit is reported when both are used up", async () => {
    const u = await seedUser(admin);
    await take(u, NOON, 1, 1);
    expect((await take(u, NOON, 1, 1)).r).toBe("global");
  });
});

describe("The day is a Jakarta day", () => {
  it("Around midnight: 16:59 UTC and 17:00 UTC are different days", async () => {
    const u = await seedUser(admin);
    const late = new Date("2026-12-26T16:59:59Z");
    for (let i = 0; i < 3; i++) await take(u, late);
    expect((await take(u, late)).r).toBe("user");
    expect(await take(u, new Date("2026-12-26T17:00:00Z"))).toEqual({ r: "ok", d: "2026-12-27", u: 1, m: 1 });
  });

  it("does not depend on the database session's zone", async () => {
    const u = await seedUser(admin);
    const r = await asUser(app, u, async () => {
      await app.query("set local time zone 'America/Los_Angeles'");
      return (await app.query("select o_day::text d from scan_take($1,25,3)", [new Date("2026-12-26T17:00:00Z")])).rows[0].d;
    });
    expect(r).toBe("2026-12-27");
  });
});

describe("One scan counts once and failures are given back", () => {
  it("refund, never below zero, and never someone else's", async () => {
    const [u, v] = [await seedUser(admin), await seedUser(admin)];
    await take(u);
    await take(v);
    await refund(u, "2026-12-26");
    await refund(u, "2026-12-26"); // nothing left to give back
    expect([await total(), await mine(u), await mine(v)]).toEqual([1, 0, 1]);
  });

  it("Failure after midnight: the earlier day is reduced", async () => {
    const u = await seedUser(admin);
    const t = await take(u, new Date("2026-12-26T16:59:50Z"));
    await take(u, new Date("2026-12-26T17:00:05Z"));
    await refund(u, t.d);
    expect([await total("2026-12-26"), await total("2026-12-27")]).toEqual([0, 1]);
  });
});

describe("Counters hold no content and are isolated", () => {
  it("columns are only day, number, and user id", async () => {
    const r = await admin.query("select table_name||'.'||column_name c from information_schema.columns where table_name like 'scan_%' order by 1");
    expect(r.rows.map((x) => x.c)).toEqual(["scan_usage_day.day", "scan_usage_day.used", "scan_usage_user.day", "scan_usage_user.used", "scan_usage_user.user_id"]);
  });

  it("Direct change is refused, other users' rows are invisible, and no identity means no call", async () => {
    const [u, v] = [await seedUser(admin), await seedUser(admin)];
    await take(u);
    for (const sql of [
      "insert into scan_usage_user (user_id, day, used) values ('" + u + "', '2026-12-26', 0)",
      "update scan_usage_user set used = 0",
      "delete from scan_usage_user",
      "select * from scan_usage_day",
      "update scan_usage_day set used = 0",
    ])
      await expect(asUser(app, u, () => app.query(sql)), sql).rejects.toThrow(/permission denied/);
    expect(await asUser(app, v, async () => (await app.query("select * from scan_usage_user")).rowCount)).toBe(0);
    expect(await asUser(app, u, async () => (await app.query("select * from scan_usage_user")).rowCount)).toBe(1);
    for (const f of ["scan_take(now(), 1, 1)", "scan_quota(now())", "scan_refund('2026-12-26')"]) await expect(app.query(`select ${f}`)).rejects.toThrow(/no identity/);
    const pub = await admin.query("select has_function_privilege('public','scan_take(timestamptz,int,int)','execute') a, has_function_privilege('public','scan_refund(date)','execute') b, has_function_privilege('public','scan_quota(timestamptz)','execute') c");
    expect(pub.rows[0]).toEqual({ a: false, b: false, c: false });
  });

  it("Clean-up: counters from 8 days ago go, from 7 days ago stay", async () => {
    const [u, v] = [await seedUser(admin), await seedUser(admin)];
    await take(v, new Date("2026-12-18T05:00:00Z"));
    await take(v, new Date("2026-12-19T05:00:00Z"));
    await take(u);
    expect((await admin.query("select day::text d from scan_usage_user where user_id=$1", [v])).rows).toEqual([{ d: "2026-12-19" }]);
    expect((await admin.query("select count(*)::int n from scan_usage_day")).rows[0].n).toBe(2);
  });
});

describe("POST /api/scan and GET /api/scan/quota", () => {
  const JPEG = (size = 64, text = "") => {
    const b = Buffer.alloc(size, 7);
    b.set([0xff, 0xd8, 0xff]);
    b.write(text, 8);
    return b;
  };
  type Reply = { status: number; body?: unknown };
  const chat = (o: unknown): Reply => ({ status: 200, body: { choices: [{ message: { content: typeof o === "string" ? o : JSON.stringify(o) }, finish_reason: "stop" }] } });
  const GOOD = { total: 45000, tanggal: "2026-12-25", toko: "Toko Uji", keyakinan: "tinggi" };
  const KEY = "kunci-penyedia-uji";

  let ctx: Ctx, A: Account, B: Account, asked: string[], logs: string[];
  let answers: Record<string, Reply | (() => Promise<Reply>)>;
  let now = NOON;

  const settings = (over: Record<string, string> = {}) =>
    scanSettings({ SCAN_ENABLED: "1", SCAN_CHAIN: "opencode=satu,opencode=dua,kenari=tiga:free", OPENCODE_API_KEY: KEY, KENARI_API_KEY: KEY, ...over })!;
  const scanner = (over: Record<string, string> = {}) =>
    new Scanner(settings(over), {
      log: (l) => logs.push(l),
      http: (async (url: string, init: RequestInit) => {
        if (!init.body) throw new Error("no list in this test");
        const { model } = JSON.parse(init.body as string);
        asked.push(model);
        const a = answers[model];
        const r = typeof a === "function" ? await a() : a;
        return Response.json(r.body ?? {}, { status: r.status });
      }) as unknown as typeof fetch,
    });

  beforeEach(async () => {
    asked = [];
    logs = [];
    answers = { satu: chat(GOOD), dua: chat(GOOD), "tiga:free": chat(GOOD) };
    now = NOON;
    ctx = makeCtx({ now: () => now, scanner: null });
    ctx.deps.scanner = scanner();
    A = await signUp(ctx, admin, register);
    B = await signUp(ctx, admin, register);
    return () => ctx.end();
  });

  const send = (a: Account | null, body: Buffer = JPEG(), o: { origin?: string; type?: string } = {}) => {
    const base = request("POST", "/api/scan", { cookie: a?.cookie, origin: o.origin });
    const headers = new Headers(base.headers);
    headers.set("content-type", o.type ?? "image/jpeg");
    return run(ctx, "scan", postScan, new Request(base.url, { method: "POST", headers, body: new Uint8Array(body) }));
  };
  const quota = async (a: Account) => (await run(ctx, "scan.quota", getScanQuota, request("GET", "/api/scan/quota", { cookie: a.cookie }))).json();
  const problem = async (r: Response) => [r.status, (await r.json()).error];

  it("Fallback counts once, and the answer carries the new quota", async () => {
    answers.satu = { status: 429 };
    answers.dua = { status: 500 };
    const r = await send(A);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ...GOOD, quota: { used: 1, cap: 25, user_used: 1, user_cap: 3, resets_at: "2026-12-26T17:00:00.000Z" } });
    expect(asked).toEqual(["satu", "dua", "tiga:free"]);
    expect([await total(), await mine(A.userId)]).toEqual([1, 1]);
  });

  it("All failed: busy, and the quota is given back", async () => {
    answers = { satu: { status: 429 }, dua: { status: 503 }, "tiga:free": { status: 500, body: { error: { message: `kenari tiga ${KEY}` } } } };
    const r = await send(A);
    expect(r.status).toBe(503);
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ error: "scan_busy" });
    expect([await total(), await mine(A.userId)]).toEqual([0, 0]);
    expect((await send(A)).status).toBe(503); // everything rests: refused without asking or taking
    expect(asked).toHaveLength(3);
  });

  it("Our own mistake: one model asked, given back", async () => {
    answers.satu = { status: 400, body: { error: { code: "bad_request" } } };
    expect(await problem(await send(A))).toEqual([503, "scan_busy"]);
    expect(asked).toEqual(["satu"]);
    expect(await total()).toBe(0);
  });

  it("Not a receipt: counted, and no other model is asked", async () => {
    answers.satu = chat({ total: null });
    expect(await problem(await send(A))).toEqual([422, "scan_unreadable"]);
    expect(asked).toEqual(["satu"]);
    expect(await mine(A.userId)).toBe(1);
  });

  it("Different problems have different codes: the user's quota and the shared one", async () => {
    for (let i = 0; i < 3; i++) expect((await send(A)).status).toBe(200);
    expect(await problem(await send(A))).toEqual([429, "scan_quota_user"]);
    expect(await quota(B)).toMatchObject({ used: 3, user_used: 0 });
    ctx.deps.scanner = scanner({ SCAN_DAILY_CAP: "3" });
    expect(await problem(await send(B))).toEqual([429, "scan_quota_global"]);
    now = new Date("2026-12-26T17:00:00Z");
    expect((await send(A)).status).toBe(200);
    expect(await quota(A)).toEqual({ used: 1, cap: 3, user_used: 1, user_cap: 3, resets_at: "2026-12-27T17:00:00.000Z" });
  });

  it("No session or foreign origin: no provider is called and nothing is counted", async () => {
    expect((await send(null)).status).toBe(401);
    expect(await problem(await send(A, JPEG(), { origin: "https://jahat.test" }))).toEqual([403, "bad_origin"]);
    expect(asked).toEqual([]);
    expect(await total()).toBe(0);
  });

  it("Too large or wrong content, whatever the type says", async () => {
    expect((await send(A, JPEG(1_572_864))).status).toBe(200);
    expect(await problem(await send(A, JPEG(1_572_865)))).toEqual([413, "too_large"]);
    expect(await problem(await send(A, Buffer.from("ini hanya teks")))).toEqual([415, "unsupported_media_type"]);
    expect((await send(A, JPEG(), { type: "text/plain" })).status).toBe(200);
    expect(asked).toHaveLength(2);
    expect(await total()).toBe(2);
  });

  it("Bursts: the eleventh in an hour, and a fifth at the same time", async () => {
    for (let i = 0; i < 10; i++) await send(A, Buffer.from("bukan gambar"));
    expect(await problem(await send(A))).toEqual([429, "rate_limited"]);
    const C = await signUp(ctx, admin, register);
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    answers.satu = async () => (await gate, chat(GOOD));
    const running = [B, B, C, C].map((a) => send(a));
    while (asked.length < 4) await new Promise((r) => setTimeout(r, 5));
    expect(await problem(await send(B))).toEqual([503, "scan_busy"]);
    open();
    expect((await Promise.all(running)).map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await total()).toBe(4);
  });

  it("Switched off: both routes say unavailable", async () => {
    ctx.deps.scanner = null;
    expect(await problem(await send(A))).toEqual([503, "unavailable"]);
    expect(await quota(A)).toEqual({ error: "unavailable" });
  });

  it("Delete all data keeps today's count; deleting the account removes it", async () => {
    for (let i = 0; i < 3; i++) await send(A);
    await run(ctx, "data.delete", deleteData, request("DELETE", "/api/data", { cookie: A.cookie, body: { confirm: "HAPUS" } }));
    expect((await quota(A)).user_used).toBe(3);
    await run(ctx, "account.delete", deleteAccount, request("DELETE", "/api/account", { cookie: A.cookie, body: { confirm: "HAPUS" } }));
    expect((await admin.query("select count(*)::int n from scan_usage_user where user_id=$1", [A.userId])).rows[0].n).toBe(0);
  });

  it("Receipts are never stored: no table, log line, or error contains the marker, amount, or key", async () => {
    answers.satu = chat({ ...GOOD, total: 7654321, toko: "PENANDA-STRUK" });
    const ok = await send(A, JPEG(200, "PENANDA-STRUK"));
    expect((await ok.json()).toko).toBe("PENANDA-STRUK");
    answers = { satu: chat("PENANDA-STRUK 7654321"), dua: { status: 500, body: { error: { message: "PENANDA-STRUK" } } }, "tiga:free": { status: 403 } };
    const bad = await (await send(B, JPEG(200, "PENANDA-STRUK"))).text();
    const tables = (await admin.query("select table_name t from information_schema.tables where table_schema='public'")).rows.map((r) => r.t);
    expect(tables).toContain("scan_usage_user");
    for (const t of tables) {
      // The amount as a value of its own: inside random hex of other tests the digits can turn up by chance.
      const n = (await admin.query(`select count(*)::int n from "${t}" x where position('PENANDA' in x::text) > 0 or x::text ~ '(^|[^0-9a-f])7654321([^0-9a-f]|$)' or position('50454e414e4441' in x::text) > 0`)).rows[0].n;
      expect(n, t).toBe(0);
    }
    const said = [bad, ...logs, ...ctx.logs].join("\n");
    for (const s of ["PENANDA", "7654321", KEY, A.userId, B.userId]) expect(said).not.toContain(s);
    expect(logs.filter((l) => l.includes("scan.try")).map((l) => Object.keys(JSON.parse(l)))).toEqual([
      ["ev", "provider", "model", "result", "http", "finish", "empty", "ms"],
      ["ev", "provider", "model", "result", "http", "finish", "empty", "ms"],
      ["ev", "provider", "model", "result", "http", "ms"],
      ["ev", "provider", "model", "result", "http", "ms"],
    ]);
  });
});
