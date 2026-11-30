import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { toB64u } from "@/lib/crypto/encoding";
import { TEST_PAYLOAD } from "@/lib/push/payload";
import type { Sender } from "@/lib/push/sender";
import { testLimiter } from "@/lib/api/push-handlers";
import { ownerPool } from "./helpers";
import { api, jsonOf, ORIGIN, randomUUID, registerUser, req, type TestUser } from "./api-helpers";

let owner: pg.Pool;
let A: TestUser;
let B: TestUser;

beforeAll(async () => {
  process.env.DATABASE_URL = process.env.TEST_APP_URL;
  process.env.APP_ORIGIN = ORIGIN;
  process.env.AUTH_MIN_RESPONSE_MS = "0";
  process.env.VAPID_PUBLIC_KEY = "kunci-uji-publik";
  process.env.VAPID_PRIVATE_KEY = "kunci-uji-privat";
  process.env.VAPID_SUBJECT = "mailto:uji@example.test";
  owner = ownerPool();
  A = await registerUser(owner);
  B = await registerUser(owner);
});
afterAll(async () => {
  await owner.end();
  const { getPrisma } = await import("@/lib/db");
  await getPrisma().$disconnect();
});
beforeEach(() => {
  resetRateLimits();
  testLimiter.clear();
});

const ep = () => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const keys = () => ({ p256dh: toB64u(randomBytes(65)), auth: toB64u(randomBytes(16)) });
const sub = (u: TestUser, endpoint = ep(), k = keys()) => api.push.subscribe(req("POST", "/api/push/subscribe", { cookie: u.cookie, body: { endpoint, ...k } }));
const rows = async (u: TestUser) => (await owner.query("SELECT endpoint, p256dh, auth, user_id FROM push_subscriptions WHERE user_id=$1", [u.userId])).rows;

describe("rute pengingat: otentikasi dan CSRF", () => {
  it("anonim 401, tanpa Origin 403, di semua rute", async () => {
    const calls: Array<[string, () => Promise<Response>, number]> = [
      ["get reminder anon", () => api.push.getReminder(req("GET", "/api/reminder")), 401],
      ["put reminder anon", () => api.push.putReminder(req("PUT", "/api/reminder", { body: {} })), 401],
      ["subscribe anon", () => api.push.subscribe(req("POST", "/api/push/subscribe", { body: {} })), 401],
      ["unsubscribe anon", () => api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { body: {} })), 401],
      ["test anon", () => api.push.sendTest(req("POST", "/api/push/test")), 401],
      ["put reminder tanpa Origin", () => api.push.putReminder(req("PUT", "/api/reminder", { cookie: A.cookie, body: {}, origin: null })), 403],
      ["subscribe tanpa Origin", () => api.push.subscribe(req("POST", "/api/push/subscribe", { cookie: A.cookie, body: {}, origin: null })), 403],
      ["unsubscribe Origin lain", () => api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: A.cookie, body: {}, origin: "https://jahat.example" })), 403],
      ["test tanpa Origin", () => api.push.sendTest(req("POST", "/api/push/test", { cookie: A.cookie, origin: null })), 403],
    ];
    for (const [name, call, status] of calls) expect((await call()).status, name).toBe(status);
  });
});

describe("langganan (PRD 10)", () => {
  it("menolak alamat yang bukan layanan push resmi (anti SSRF) dan kunci rusak", async () => {
    const bad = [
      "http://fcm.googleapis.com/fcm/send/x", // bukan https
      "https://evil.example.com/push",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/push",
      "https://fcm.googleapis.com.evil.com/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://googleapis.com/x",
      `https://fcm.googleapis.com/${"a".repeat(1100)}`,
      "javascript:alert(1)",
      "bukan url",
    ];
    for (const endpoint of bad) expect((await sub(A, endpoint)).status, endpoint).toBe(400);
    expect((await sub(A, ep(), { p256dh: toB64u(randomBytes(64)), auth: toB64u(randomBytes(16)) })).status).toBe(400);
    expect((await sub(A, ep(), { p256dh: toB64u(randomBytes(65)), auth: toB64u(randomBytes(15)) })).status).toBe(400);
    expect((await sub(A, ep(), { p256dh: "***", auth: "***" })).status).toBe(400);
    expect(await rows(A)).toHaveLength(0);
  });

  it("layanan resmi diterima: Google, Mozilla, Apple, Windows", async () => {
    const u = await registerUser(owner);
    for (const host of ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "wns2-par02p.notify.windows.com", "eu1.push.services.mozilla.com"]) {
      expect((await sub(u, `https://${host}/x/${randomUUID()}`)).status, host).toBe(201);
    }
  });

  it("idempoten: langganan ulang pada perangkat yang sama memperbarui kunci, tidak menggandakan", async () => {
    const u = await registerUser(owner);
    const endpoint = ep();
    const k1 = keys();
    const k2 = keys();
    expect((await sub(u, endpoint, k1)).status).toBe(201);
    expect((await sub(u, endpoint, k2)).status).toBe(200);
    const r = await rows(u);
    expect(r).toHaveLength(1);
    expect(r[0].p256dh).toBe(k2.p256dh);
  });

  it("batas 10 perangkat per akun", async () => {
    const u = await registerUser(owner);
    for (let i = 0; i < 10; i++) expect((await sub(u)).status).toBe(201);
    expect((await sub(u)).status).toBe(422);
    const existing = (await rows(u))[0].endpoint as string;
    expect((await sub(u, existing)).status).toBe(200); // memperbarui yang ada tetap boleh
  });

  it("IDOR: B tidak bisa mengambil alih, melihat, atau menghapus langganan A", async () => {
    const endpoint = ep();
    const kA = keys();
    expect((await sub(A, endpoint, kA)).status).toBe(201);

    // ambil alih endpoint yang sama: ditolak, baris A utuh
    const takeover = await sub(B, endpoint, keys());
    expect(takeover.status).toBe(409);
    const a = (await rows(A)).find((r) => r.endpoint === endpoint)!;
    expect(a.user_id).toBe(A.userId);
    expect(a.p256dh).toBe(kA.p256dh);
    expect((await rows(B)).some((r) => r.endpoint === endpoint)).toBe(false);

    // hapus milik A: 404 (sama dengan tidak ada), tetap ada
    const del = await api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: B.cookie, body: { endpoint } }));
    expect(del.status).toBe(404);
    const ghost = await api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: B.cookie, body: { endpoint: ep() } }));
    expect(await jsonOf(del)).toEqual(await jsonOf(ghost));
    expect((await rows(A)).some((r) => r.endpoint === endpoint)).toBe(true);

    // daftar milik B tidak memuat A, dan kunci tidak pernah dikembalikan
    const gb = await jsonOf(await api.push.getReminder(req("GET", "/api/reminder", { cookie: B.cookie })));
    expect(JSON.stringify(gb)).not.toContain(endpoint);
    const ga = await jsonOf(await api.push.getReminder(req("GET", "/api/reminder", { cookie: A.cookie })));
    const subsA = ga.subscriptions as Array<Record<string, unknown>>;
    expect(subsA.some((x) => x.endpoint === endpoint)).toBe(true);
    for (const x of subsA) expect(Object.keys(x).sort()).toEqual(["createdAt", "deviceLabel", "endpoint", "id"]);
    expect(JSON.stringify(ga)).not.toContain(kA.p256dh);
    expect(JSON.stringify(ga)).not.toContain(kA.auth);
  });

  it("matikan di perangkat ini: 200 lalu 404", async () => {
    const u = await registerUser(owner);
    const endpoint = ep();
    await sub(u, endpoint);
    expect((await api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: u.cookie, body: { endpoint } }))).status).toBe(200);
    expect((await api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: u.cookie, body: { endpoint } }))).status).toBe(404);
    expect((await api.push.unsubscribe(req("DELETE", "/api/push/subscribe", { cookie: u.cookie, body: {} }))).status).toBe(400);
  });
});

describe("pengaturan pengingat", () => {
  const put = (u: TestUser, body: unknown) => api.push.putReminder(req("PUT", "/api/reminder", { cookie: u.cookie, body }));

  it("bawaan: nonaktif, 20:00, semua hari; kunci publik VAPID ikut dikirim", async () => {
    const u = await registerUser(owner);
    const g = await jsonOf(await api.push.getReminder(req("GET", "/api/reminder", { cookie: u.cookie })));
    expect(g).toMatchObject({ enabled: false, timeLocal: "20:00", days: 127, tz: "Asia/Jakarta", vapidPublicKey: "kunci-uji-publik", subscriptions: [] });
    expect(JSON.stringify(g)).not.toContain("kunci-uji-privat"); // kunci privat tidak pernah keluar
  });

  it("menyimpan jam, hari, dan zona; zona ikut ke users.tz", async () => {
    const u = await registerUser(owner);
    const r = await put(u, { enabled: true, timeLocal: "07:30", days: 0b0011111, tz: "Asia/Makassar" });
    expect(r.status).toBe(200);
    const row = (await owner.query("SELECT enabled, time_local, days FROM reminders WHERE user_id=$1", [u.userId])).rows[0];
    expect(row).toEqual({ enabled: true, time_local: "07:30", days: 31 });
    expect((await owner.query("SELECT tz FROM users WHERE id=$1", [u.userId])).rows[0].tz).toBe("Asia/Makassar");
    const g = await jsonOf(await api.push.getReminder(req("GET", "/api/reminder", { cookie: u.cookie })));
    expect(g).toMatchObject({ enabled: true, timeLocal: "07:30", days: 31, tz: "Asia/Makassar" });
  });

  it("validasi: jam, hari, zona, tipe, minimal satu hari", async () => {
    const u = await registerUser(owner);
    const bads: unknown[] = [
      { enabled: true, timeLocal: "24:00", days: 127 },
      { enabled: true, timeLocal: "8:00", days: 127 },
      { enabled: true, timeLocal: "20:60", days: 127 },
      { enabled: true, timeLocal: "20:00", days: 128 },
      { enabled: true, timeLocal: "20:00", days: -1 },
      { enabled: true, timeLocal: "20:00", days: 1.5 },
      { enabled: "ya", timeLocal: "20:00", days: 127 },
      { enabled: true, timeLocal: "20:00", days: 127, tz: "Bukan/Zona" },
      { enabled: true, timeLocal: "20:00", days: 0 }, // aktif tanpa hari
      {},
    ];
    for (const b of bads) expect((await put(u, b)).status, JSON.stringify(b)).toBe(400);
    expect((await put(u, { enabled: false, timeLocal: "20:00", days: 0 })).status).toBe(200); // nonaktif boleh tanpa hari
  });

  it("IDOR: pengaturan B tidak mengubah A", async () => {
    await put(A, { enabled: true, timeLocal: "06:00", days: 127 });
    await put(B, { enabled: false, timeLocal: "22:00", days: 1 });
    const a = await jsonOf(await api.push.getReminder(req("GET", "/api/reminder", { cookie: A.cookie })));
    expect(a).toMatchObject({ enabled: true, timeLocal: "06:00", days: 127 });
    // identitas dari badan permintaan diabaikan
    await put(B, { enabled: true, timeLocal: "23:00", days: 3, userId: A.userId, user_id: A.userId });
    expect((await owner.query("SELECT time_local FROM reminders WHERE user_id=$1", [A.userId])).rows[0].time_local).toBe("06:00");
  });
});

describe("tombol Kirim tes", () => {
  const record = () => {
    const calls: Array<{ endpoint: string; payload: string }> = [];
    const statusFor: Record<string, number> = {};
    const sender: Sender = async (s, payload) => {
      calls.push({ endpoint: s.endpoint, payload });
      return { status: statusFor[s.endpoint] ?? 201 };
    };
    return { calls, sender, statusFor };
  };
  const test = (u: TestUser, sender: Sender) => api.push.sendTest(req("POST", "/api/push/test", { cookie: u.cookie }), { sender });

  it("hanya ke perangkat milik sendiri, dengan muatan umum", async () => {
    const a = await registerUser(owner);
    const b = await registerUser(owner);
    const ea = ep();
    const eb = ep();
    await sub(a, ea);
    await sub(b, eb);
    const rec = record();
    const res = await test(a, rec.sender);
    expect(await jsonOf(res)).toEqual({ sent: 1, removed: 0, failed: 0 });
    expect(rec.calls.map((c) => c.endpoint)).toEqual([ea]);
    expect(rec.calls[0].payload).toBe(TEST_PAYLOAD);
    expect((await owner.query("SELECT last_ok_at FROM push_subscriptions WHERE endpoint=$1", [ea])).rows[0].last_ok_at).not.toBeNull();
    expect((await owner.query("SELECT last_ok_at FROM push_subscriptions WHERE endpoint=$1", [eb])).rows[0].last_ok_at).toBeNull();
  });

  it("410 dan 404 menghapus langganan; 500 tetap disimpan dan dihitung gagal", async () => {
    const u = await registerUser(owner);
    const [gone, missing, flaky, ok] = [ep(), ep(), ep(), ep()];
    for (const e of [gone, missing, flaky, ok]) await sub(u, e);
    const rec = record();
    rec.statusFor[gone] = 410;
    rec.statusFor[missing] = 404;
    rec.statusFor[flaky] = 500;
    const res = await jsonOf(await test(u, rec.sender));
    expect(res).toEqual({ sent: 1, removed: 2, failed: 1 });
    const left = (await rows(u)).map((r) => r.endpoint).sort();
    expect(left).toEqual([flaky, ok].sort());
  });

  it("tanpa perangkat 404; dibatasi 5 per menit; tanpa konfigurasi server 503", async () => {
    const u = await registerUser(owner);
    const rec = record();
    expect((await test(u, rec.sender)).status).toBe(404);
    await sub(u);
    // 404 di atas sudah memakai 1 jatah; 4 lagi boleh, yang ke-6 ditolak
    for (let i = 0; i < 4; i++) expect((await test(u, rec.sender)).status).toBe(200);
    const limited = await test(u, rec.sender);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    // pengguna lain tidak terkena batas ini
    const v = await registerUser(owner);
    await sub(v);
    expect((await test(v, rec.sender)).status).toBe(200);

    const saved = { ...process.env };
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    testLimiter.clear();
    expect((await test(v, rec.sender)).status).toBe(503);
    Object.assign(process.env, saved);
  });
});
