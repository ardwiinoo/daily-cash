import type { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteData } from "@/lib/api/account";
import { register } from "@/lib/api/auth";
import { putEntry } from "@/lib/api/entries";
import { getReminders, putReminders, subscribePush, testPush, unsubscribePush } from "@/lib/api/reminders";
import { REMINDER_BODY } from "@/lib/domain/reminders";
import { reminderPayload, vapidFromEnv, type Sender } from "@/lib/server/push";
import { runDueReminders } from "@/lib/server/reminders";
import { adminClient } from "./helpers";
import { FAKE_ENVELOPE, b64u, makeCtx, newEntryId, request, run, signUp, type Account, type Ctx } from "./api-helpers";

let admin: Client;
let sent: { endpoint: string; payload: string }[];
let status: Record<string, number>;
const sender: Sender = async (to, payload) => {
  sent.push({ endpoint: to.endpoint, payload });
  return { status: status[to.endpoint] ?? 201 };
};
let ctx: Ctx;
const VAPID = { publicKey: b64u(65), privateKey: b64u(32), subject: "mailto:uji@example.test" };
beforeAll(async () => {
  admin = await adminClient();
  ctx = makeCtx({ vapid: VAPID, sender });
});
afterAll(async () => {
  await ctx.end();
  await admin.end();
});
beforeEach(async () => {
  sent = [];
  status = {};
  await admin.query("update reminders set enabled = false");
});

const endpointOf = () => `https://fcm.googleapis.com/fcm/send/${b64u(16)}`;
const subBody = (endpoint = endpointOf()) => ({ endpoint, p256dh: b64u(65), auth: b64u(16), device_label: "Ponsel uji" });
const as = (a: Account, fn: Parameters<typeof run>[2], method: string, path: string, body?: unknown, c: Ctx = ctx) => run(c, "t", fn, request(method, path, { cookie: a.cookie, body }));
const settings = (over: Record<string, unknown> = {}) => ({ enabled: true, time: "20:00", days: 127, tz: "Asia/Jakarta", ...over });
const subscribe = async (a: Account, endpoint = endpointOf()) => {
  const r = await as(a, subscribePush, "POST", "/api/push", subBody(endpoint));
  expect(r.status).toBe(204);
  return endpoint;
};
// 2026-12-14 is a Monday. 13:00Z = 20:00 in Jakarta.
const MORNING = new Date("2026-12-14T01:00:00Z"); // 08:00 Jakarta, before the chosen time
const DUE = new Date("2026-12-14T13:00:00Z");
const mine = (endpoint: string) => sent.filter((s) => s.endpoint === endpoint);
const setup = async (over: Record<string, unknown> = {}) => {
  const a = await signUp(ctx, admin, register);
  const endpoint = await subscribe(a);
  const c = makeCtx({ vapid: VAPID, sender, now: () => MORNING });
  expect((await as(a, putReminders, "PUT", "/api/reminders", settings(over), c)).status).toBe(204);
  await c.end();
  return { a, endpoint };
};
const tick = (now: Date) => runDueReminders(ctx.pool, now, sender);

describe("Reminder settings belong to the user", () => {
  it("Save settings: a later read returns them and the time zone", async () => {
    const a = await signUp(ctx, admin, register);
    const put = await as(a, putReminders, "PUT", "/api/reminders", settings({ time: "19:30", days: 0b0111110, tz: "Asia/Makassar" }));
    expect(put.status).toBe(204);
    const got = await (await as(a, getReminders, "GET", "/api/reminders")).json();
    expect(got).toMatchObject({ enabled: true, time: "19:30", days: 62, tz: "Asia/Makassar", configured: true, devices: [] });
  });
  it("Defaults for a new user: off, 20:00, every day", async () => {
    const a = await signUp(ctx, admin, register);
    expect(await (await as(a, getReminders, "GET", "/api/reminders")).json()).toMatchObject({ enabled: false, time: "20:00", days: 127 });
  });
  it("Invalid input is rejected and nothing changes", async () => {
    const a = await signUp(ctx, admin, register);
    for (const bad of [{ time: "25:99" }, { days: 0 }, { days: 200 }, { tz: "Mars/Base" }, { enabled: "yes" }]) {
      expect((await as(a, putReminders, "PUT", "/api/reminders", settings(bad))).status).toBe(400);
    }
    expect(await (await as(a, getReminders, "GET", "/api/reminders")).json()).toMatchObject({ enabled: false });
  });
  it("Other users only ever see and change their own settings", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    await as(a, putReminders, "PUT", "/api/reminders", settings({ time: "06:00" }));
    await subscribe(a);
    const seen = await (await as(b, getReminders, "GET", "/api/reminders")).json();
    expect([seen.time, seen.devices]).toEqual(["20:00", []]);
    expect((await run(ctx, "t", getReminders, request("GET", "/api/reminders"))).status).toBe(401);
  });
  it("Turning it on after today's time has passed schedules the first reminder for tomorrow", async () => {
    const a = await signUp(ctx, admin, register);
    await subscribe(a);
    const late = makeCtx({ vapid: VAPID, sender, now: () => new Date("2026-12-14T14:00:00Z") }); // 21:00 Jakarta
    await as(a, putReminders, "PUT", "/api/reminders", settings(), late);
    await late.end();
    await tick(new Date("2026-12-14T14:05:00Z"));
    expect(sent.length).toBe(0);
    await tick(new Date("2026-12-15T13:00:00Z"));
    expect(sent.length).toBe(1);
  });
});

describe("Devices subscribe only on a user action", () => {
  it("Subscribe stores it and the device list shows a fingerprint, never the endpoint", async () => {
    const a = await signUp(ctx, admin, register);
    const endpoint = await subscribe(a);
    const text = JSON.stringify(await (await as(a, getReminders, "GET", "/api/reminders")).json());
    expect(text).toContain("Ponsel uji");
    expect(text).not.toContain(endpoint);
    expect(text).not.toContain(VAPID.privateKey);
  });
  it("Disallowed endpoint is refused and no outbound request is made", async () => {
    const a = await signUp(ctx, admin, register);
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://example.com/x", "https://fcm.googleapis.com:444/x"]) {
      expect((await as(a, subscribePush, "POST", "/api/push", { ...subBody(), endpoint })).status).toBe(400);
    }
    expect((await as(a, subscribePush, "POST", "/api/push", { ...subBody(), p256dh: "short" })).status).toBe(400);
    expect(sent).toEqual([]);
  });
  it("Device limit: the 11th is refused, re-subscribing an existing one is not counted twice", async () => {
    const a = await signUp(ctx, admin, register);
    const first = await subscribe(a);
    for (let i = 1; i < 10; i++) await subscribe(a);
    expect((await as(a, subscribePush, "POST", "/api/push", subBody())).status).toBe(409);
    await subscribe(a, first);
    expect((await (await as(a, getReminders, "GET", "/api/reminders")).json()).devices).toHaveLength(10);
  });
  it("Unsubscribe removes it, and only the caller's own", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    const ea = await subscribe(a);
    expect((await as(b, unsubscribePush, "DELETE", "/api/push", { endpoint: ea })).status).toBe(204);
    expect((await (await as(a, getReminders, "GET", "/api/reminders")).json()).devices).toHaveLength(1);
    await as(a, unsubscribePush, "DELETE", "/api/push", { endpoint: ea });
    expect((await (await as(a, getReminders, "GET", "/api/reminders")).json()).devices).toHaveLength(0);
  });
  it("The same browser used by a second account moves to that account", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    const e = await subscribe(a);
    await subscribe(b, e);
    expect((await (await as(a, getReminders, "GET", "/api/reminders")).json()).devices).toHaveLength(0);
    expect((await (await as(b, getReminders, "GET", "/api/reminders")).json()).devices).toHaveLength(1);
  });
});

describe("One generic reminder per day", () => {
  it("Due reminder: one notification per device and the day is marked", async () => {
    const { endpoint } = await setup();
    await tick(DUE);
    expect(mine(endpoint)).toHaveLength(1);
  });
  it("Already recorded: nothing is sent and the day is handled", async () => {
    const { a, endpoint } = await setup();
    const id = newEntryId();
    await run(ctx, "e", (r, d) => putEntry(r, d, id), request("PUT", `/api/entries/${id}`, { cookie: a.cookie, body: { occurred_on: "2026-12-14", ciphertext: FAKE_ENVELOPE(), key_version: 1 } }));
    await tick(DUE);
    expect(mine(endpoint)).toHaveLength(0);
    await tick(new Date("2026-12-14T13:30:00Z"));
    expect(mine(endpoint)).toHaveLength(0);
  });
  it("A record from another day does not skip the reminder", async () => {
    const { a, endpoint } = await setup();
    const id = newEntryId();
    await run(ctx, "e", (r, d) => putEntry(r, d, id), request("PUT", `/api/entries/${id}`, { cookie: a.cookie, body: { occurred_on: "2026-12-13", ciphertext: FAKE_ENVELOPE(), key_version: 1 } }));
    await tick(DUE);
    expect(mine(endpoint)).toHaveLength(1);
  });
  it("Sent once: a second tick, or two ticks at once, send nothing more", async () => {
    const { endpoint } = await setup();
    await Promise.all([tick(DUE), tick(DUE), tick(new Date("2026-12-14T13:01:00Z"))]);
    await tick(new Date("2026-12-14T14:00:00Z"));
    expect(mine(endpoint)).toHaveLength(1);
    await tick(new Date("2026-12-15T13:00:00Z"));
    expect(mine(endpoint)).toHaveLength(2);
  });
  it("Not a selected day, off, or too late", async () => {
    const weekdays = await setup({ days: 0b0111110 });
    await tick(new Date("2026-12-13T13:00:00Z")); // Sunday
    expect(mine(weekdays.endpoint)).toHaveLength(0);
    const off = await setup({ enabled: false });
    await tick(DUE);
    expect(mine(off.endpoint)).toHaveLength(0);
    const late = await setup();
    await tick(new Date("2026-12-14T15:01:00Z")); // 22:01 local
    expect(mine(late.endpoint)).toHaveLength(0);
    await tick(new Date("2026-12-14T14:59:00Z"));
    expect(mine(late.endpoint)).toHaveLength(1);
  });
  it("Time zone: each user is reminded at their own local time", async () => {
    const jkt = await setup();
    const tokyo = await setup({ tz: "Asia/Tokyo" });
    await tick(new Date("2026-12-14T13:30:00Z")); // 20:30 Jakarta, 22:30 Tokyo
    expect([mine(jkt.endpoint).length, mine(tokyo.endpoint).length]).toEqual([1, 0]);
    await tick(new Date("2026-12-14T11:00:00Z")); // 20:00 Tokyo (earlier clock, same Monday)
    expect(mine(tokyo.endpoint)).toHaveLength(1);
  });
});

describe("The notification carries no user data", () => {
  it("Payload is the fixed text and link, and logs hold no endpoint or key", async () => {
    const { endpoint } = await setup();
    await tick(DUE);
    expect(JSON.parse(mine(endpoint)[0].payload)).toEqual({ title: "Kas Harian", body: REMINDER_BODY, url: "/" });
    expect(mine(endpoint)[0].payload).toBe(reminderPayload());
    const logs = ctx.logs.join("\n");
    expect(logs).not.toContain(endpoint);
    expect(logs).not.toContain(VAPID.privateKey);
  });
});

describe("Dead devices are cleaned up", () => {
  it("410 and 404 delete the subscription, 503 keeps it, success stamps last_ok_at", async () => {
    const gone = await setup();
    const missing = await setup();
    const flaky = await setup();
    const fine = await setup();
    status[gone.endpoint] = 410;
    status[missing.endpoint] = 404;
    status[flaky.endpoint] = 503;
    const r = await tick(DUE);
    expect(r.dropped).toBeGreaterThanOrEqual(2);
    const left = async (e: string) => (await admin.query("select last_ok_at from push_subscriptions where endpoint = $1", [e])).rows;
    expect(await left(gone.endpoint)).toHaveLength(0);
    expect(await left(missing.endpoint)).toHaveLength(0);
    expect(await left(flaky.endpoint)).toHaveLength(1);
    expect((await left(fine.endpoint))[0].last_ok_at).not.toBeNull();
  });
});

describe("Test button", () => {
  it("Sends the fixed text to the caller's own devices only", async () => {
    const a = await signUp(ctx, admin, register);
    const b = await signUp(ctx, admin, register);
    const ea = await subscribe(a);
    const eb = await subscribe(b);
    const res = await as(a, testPush, "POST", "/api/push/test");
    expect(await res.json()).toEqual({ sent: 1, failed: 0 });
    expect([mine(ea).length, mine(eb).length]).toEqual([1, 0]);
    expect(mine(ea)[0].payload).toBe(reminderPayload());
  });
  it("Rate limit: the sixth test in an hour is refused", async () => {
    const a = await signUp(ctx, admin, register);
    await subscribe(a);
    const c = makeCtx({ vapid: VAPID, sender });
    for (let i = 0; i < 5; i++) expect((await as(a, testPush, "POST", "/api/push/test", undefined, c)).status).toBe(200);
    const sixth = await as(a, testPush, "POST", "/api/push/test", undefined, c);
    expect([sixth.status, sixth.headers.get("retry-after") !== null]).toEqual([429, true]);
    await c.end();
  });
  it("No device: says a device must be enabled first", async () => {
    const a = await signUp(ctx, admin, register);
    const res = await as(a, testPush, "POST", "/api/push/test");
    expect([res.status, (await res.json()).reason]).toEqual([409, "no_device"]);
  });
});

describe("Reminders are optional infrastructure", () => {
  it("Not configured: settings readable, subscribe and test unavailable, no key in the response", async () => {
    const c = makeCtx({ vapid: null, sender });
    const a = await signUp(c, admin, register);
    const got = await (await as(a, getReminders, "GET", "/api/reminders", undefined, c)).json();
    expect([got.configured, got.public_key]).toEqual([false, null]);
    expect((await as(a, subscribePush, "POST", "/api/push", subBody(), c)).status).toBe(503);
    expect((await as(a, testPush, "POST", "/api/push/test", undefined, c)).status).toBe(503);
    await c.end();
  });
  it("Configured: the public key is returned, the private key never", async () => {
    const a = await signUp(ctx, admin, register);
    const text = JSON.stringify(await (await as(a, getReminders, "GET", "/api/reminders")).json());
    expect(text).toContain(VAPID.publicKey);
    expect(text).not.toContain(VAPID.privateKey);
  });
  it("Environment reading: missing or malformed variables switch it off", () => {
    expect(vapidFromEnv({})).toBeNull();
    expect(vapidFromEnv({ VAPID_PUBLIC_KEY: "x", VAPID_PRIVATE_KEY: "y", VAPID_SUBJECT: "mailto:a@b.test" })).toBeNull();
    expect(vapidFromEnv({ VAPID_PUBLIC_KEY: VAPID.publicKey, VAPID_PRIVATE_KEY: VAPID.privateKey, VAPID_SUBJECT: "ftp://x" })).toBeNull();
    expect(vapidFromEnv({ VAPID_PUBLIC_KEY: VAPID.publicKey, VAPID_PRIVATE_KEY: VAPID.privateKey, VAPID_SUBJECT: "mailto:a@b.test" })).toEqual({ ...VAPID, subject: "mailto:a@b.test" });
  });
});

describe("Data removal covers reminders", () => {
  it("Delete all data removes subscriptions and turns the reminder off", async () => {
    const { a, endpoint } = await setup();
    const res = await run(ctx, "d", deleteData, request("DELETE", "/api/data", { cookie: a.cookie, body: { confirm: "HAPUS" } }));
    expect(res.status).toBe(204);
    const got = await (await as(a, getReminders, "GET", "/api/reminders")).json();
    expect([got.enabled, got.devices]).toEqual([false, []]);
    await tick(DUE);
    expect(mine(endpoint)).toHaveLength(0);
  });
});
