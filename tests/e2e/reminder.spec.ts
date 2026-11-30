import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { ctxDefaults, dbQuery, freshUser, revealLazy, userIdOf } from "./helpers";

// Fase 5: pengingat harian (Web Push). Chromium tanpa kepala tidak punya layanan push, jadi PushManager
// dipalsukan di sisi peramban; server berjalan dengan PUSH_FAKE=1 (tidak menghubungi layanan push mana pun).
// Penjadwal dan pengiriman diuji lengkap dengan jam palsu di tests/db/scheduler.test.ts.

test.setTimeout(120_000);

async function stubPush(page: Page) {
  const keys = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
  const endpoint = `https://push.example.test/e2e/${randomBytes(8).toString("hex")}`;
  await page.addInitScript(
    ({ keys, endpoint }) => {
      const w = window as unknown as { __perm: number };
      w.__perm = 0;
      // Chromium tanpa kepala selalu melaporkan izin "denied"; izin dipalsukan: default -> granted saat diminta.
      let state: NotificationPermission = "default";
      Object.defineProperty(Notification, "permission", { get: () => state });
      Notification.requestPermission = (async () => {
        w.__perm++;
        state = "granted";
        return state;
      }) as typeof Notification.requestPermission;
      // langganan bertahan antar muat ulang (seperti PushManager asli): ditandai di sessionStorage
      const make = () => ({
        endpoint,
        toJSON: () => ({ endpoint, keys }),
        unsubscribe: async () => {
          sessionStorage.removeItem("fake-push");
          return true;
        },
      });
      PushManager.prototype.getSubscription = async () => (sessionStorage.getItem("fake-push") ? (make() as unknown as PushSubscription) : null);
      PushManager.prototype.subscribe = async () => {
        sessionStorage.setItem("fake-push", "1");
        return make() as unknown as PushSubscription;
      };
    },
    { keys, endpoint },
  );
  return { keys, endpoint };
}

const db = async (userId: string) => ({
  reminder: (await dbQuery("SELECT enabled, time_local, days FROM reminders WHERE user_id=$1", [userId]))[0],
  subs: await dbQuery("SELECT endpoint, p256dh, last_ok_at FROM push_subscriptions WHERE user_id=$1", [userId]),
});

test.describe("Pengingat (PRD 10)", () => {
  test("penjelasan dulu; izin hanya diminta setelah tombol diketuk; aktifkan, atur, tes, matikan", async ({ browser }) => {
    const u = await freshUser(browser);
    const { page, problems } = u;
    const { endpoint, keys } = await stubPush(page);
    const uid = await userIdOf(page);

    await page.goto("/profil");
    await revealLazy(page, "reminder");
    const about = page.getByTestId("reminder-about");
    await expect(about).toContainText("sudah catat pengeluaran hari ini?");
    await expect(about).toContainText("tanpa nama atau nominal");
    await expect(about).toContainText("dipasang ke layar utama");
    await expect(about).toContainText("iOS 16.4");
    await expect(about).toContainText("layanan push Google atau Apple");
    await expect(about).toContainText("tertunda");
    await expect(about).toContainText("bukan jaminan");
    await expect(page.getByTestId("reminder-enable")).toBeVisible();

    // izin belum diminta saat halaman dibuka
    expect(await page.evaluate(() => (window as unknown as { __perm: number }).__perm)).toBe(0);
    expect((await db(uid)).subs).toHaveLength(0);

    await page.getByTestId("reminder-enable").click();
    await expect(page.getByTestId("reminder-form")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __perm: number }).__perm)).toBe(1);
    let row = await db(uid);
    expect(row.reminder).toEqual({ enabled: true, time_local: "20:00", days: 127 });
    expect(row.subs.map((r) => r.endpoint)).toEqual([endpoint]);
    expect(row.subs[0].p256dh).toBe(keys.p256dh);
    await expect(page.getByTestId("reminder-devices")).toContainText("Chrome");

    // atur jam dan hari (Sen-Jum), simpan
    await page.getByTestId("reminder-time").fill("07:15");
    await page.getByTestId("day-5").click(); // Sab mati
    await page.getByTestId("day-6").click(); // Min mati
    await expect(page.getByTestId("day-0")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("day-5")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("reminder-save").click();
    await expect(page.locator(".dc-toast")).toContainText("Pengingat disimpan: 07:15");
    row = await db(uid);
    expect(row.reminder).toEqual({ enabled: true, time_local: "07:15", days: 31 });
    expect((await dbQuery("SELECT tz FROM users WHERE id=$1", [uid]))[0].tz).toBe(ctxDefaults.timezoneId); // zona perangkat tersimpan

    // muat ulang: pengaturan dan status perangkat dipulihkan
    await page.reload();
    await revealLazy(page, "reminder");
    await expect(page.getByTestId("reminder-time")).toHaveValue("07:15");
    await expect(page.getByTestId("day-6")).toHaveAttribute("aria-pressed", "false");

    // tombol nyala/mati
    await page.getByTestId("reminder-toggle").click();
    await expect(page.getByTestId("reminder-toggle")).toHaveText("Mati");
    expect((await db(uid)).reminder.enabled).toBe(false);
    await page.getByTestId("reminder-toggle").click();
    await expect(page.getByTestId("reminder-toggle")).toHaveText("Nyala");

    // kirim tes
    await page.getByTestId("reminder-test").click();
    await expect(page.locator(".dc-toast")).toContainText("Tes terkirim");
    expect((await db(uid)).subs[0].last_ok_at).not.toBeNull();

    // semua hari dimatikan: peringatan di UI
    for (let i = 0; i < 5; i++) await page.getByTestId(`day-${i}`).click();
    await expect(page.getByText("Pilih minimal satu hari")).toBeVisible();

    // matikan di perangkat ini: langganan hilang dan pengingat nonaktif
    await page.getByTestId("reminder-off-here").click();
    await expect(page.getByTestId("reminder-enable")).toBeVisible();
    row = await db(uid);
    expect(row.subs).toHaveLength(0);
    expect(row.reminder.enabled).toBe(false);
    expect(problems).toEqual([]);
  });

  test("izin ditolak: instruksi mengaktifkan ulang, tombol tidak ada, izin tidak diminta", async ({ browser }) => {
    const u = await freshUser(browser);
    const { page, problems } = u;
    await page.addInitScript(() => {
      Object.defineProperty(Notification, "permission", { get: () => "denied" });
      const w = window as unknown as { __perm: number };
      w.__perm = 0;
      Notification.requestPermission = (async () => {
        w.__perm++;
        return "denied";
      }) as typeof Notification.requestPermission;
    });
    await page.goto("/profil");
    await revealLazy(page, "reminder");
    await expect(page.getByTestId("reminder-denied")).toContainText("Izin notifikasi ditolak");
    await expect(page.getByTestId("reminder-denied")).toContainText("Izinkan");
    await expect(page.getByTestId("reminder-enable")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __perm: number }).__perm)).toBe(0);
    expect(problems).toEqual([]);
  });

  test("iPhone yang belum dipasang ke layar utama: penjelasan cara memasang", async ({ browser }) => {
    const ctx = await browser.newContext({ ...ctxDefaults,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      extraHTTPHeaders: { "x-forwarded-for": "10.30.0.7" },
    });
    const page = await ctx.newPage();
    // peramban iOS biasa tidak punya PushManager sebelum dipasang
    await page.addInitScript(() => {
      // @ts-expect-error simulasi iOS non-standalone
      delete window.PushManager;
    });
    // masuk lewat akun baru
    const { makeInvite, registerFlow } = await import("./helpers");
    await registerFlow(page, await makeInvite());
    await page.goto("/profil");
    await revealLazy(page, "reminder");
    await expect(page.getByTestId("reminder-ios")).toContainText("Tambah ke Layar Utama");
    await expect(page.getByTestId("reminder-enable")).toHaveCount(0);
    await ctx.close();
  });

  test("langganan hanya bisa untuk layanan push resmi dan tidak bocor antar akun (lewat API)", async ({ browser }) => {
    const a = await freshUser(browser);
    const b = await freshUser(browser);
    const ep = `https://push.example.test/e2e/${randomBytes(6).toString("hex")}`;
    const body = { endpoint: ep, p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
    const post = (p: Page, data: unknown) => p.request.post("/api/push/subscribe", { data, headers: { origin: "http://localhost:3100" } });
    expect((await post(a.page, body)).status()).toBe(201);
    expect((await post(b.page, body)).status()).toBe(409); // alamat yang sama dari akun lain ditolak
    expect((await post(a.page, { ...body, endpoint: "http://insecure.example/x" })).status()).toBe(400);
    const list = await b.page.request.get("/api/reminder");
    expect(JSON.stringify(await list.json())).not.toContain(ep);
    expect(a.problems.concat(b.problems)).toEqual([]);
  });
});
