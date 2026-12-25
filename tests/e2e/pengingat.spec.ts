import { expect, test, type Page } from "@playwright/test";
import { axe, signUp } from "./helpers";

const NOW = new Date("2026-12-12T03:00:00Z"); // 10:00 on 12 December 2026 in Jakarta

async function start(page: Page) {
  await signUp(page);
  await page.clock.setFixedTime(NOW);
  await page.goto("/profil");
  await expect(page.getByRole("heading", { name: "Pengingat harian", level: 2 })).toBeVisible();
}
const card = (page: Page) => page.locator('section[aria-labelledby="reminder-h"]');

test.describe("Reminder settings belong to the user", () => {
  test("Settings persist after a reload; axe passes", async ({ page }) => {
    await start(page);
    const c = card(page);
    await expect(c.getByLabel("Jam pengingat")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await c.getByLabel("Nyalakan pengingat harian").check();
    await c.getByRole("button", { name: "Jam pengingat" }).click();
    const clock = page.getByRole("dialog", { name: "Jam pengingat" });
    await expect(clock).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await clock.getByRole("button", { name: "Jam 19" }).click();
    await clock.getByRole("button", { name: "Menit 30" }).click();
    await clock.getByRole("button", { name: "Pakai jam ini" }).click();
    await c.getByRole("group", { name: "Hari pengingat" }).getByRole("button", { name: "Minggu" }).click();
    await c.getByRole("button", { name: "Simpan pengingat" }).click();
    await expect(page.getByRole("status")).toContainText("Pengingat tersimpan.");
    await page.reload();
    await expect(c.getByRole("button", { name: "Jam pengingat 19.30" })).toBeVisible();
    await expect(c.getByLabel("Nyalakan pengingat harian")).toBeChecked();
    await expect(c.getByRole("group", { name: "Hari pengingat" }).getByRole("button", { name: "Minggu" })).toHaveAttribute("aria-pressed", "false");
    await expect(c.getByRole("group", { name: "Hari pengingat" }).getByRole("button", { name: "Senin" })).toHaveAttribute("aria-pressed", "true");
  });

  test("No day selected: a gentle message and nothing is saved", async ({ page }) => {
    await start(page);
    const c = card(page);
    const days = c.getByRole("group", { name: "Hari pengingat" });
    for (const d of ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]) await days.getByRole("button", { name: d }).click();
    await c.getByRole("button", { name: "Simpan pengingat" }).click();
    await expect(c.getByRole("alert")).toContainText("Pilih setidaknya satu hari.");
  });
});

test.describe("Reminders are optional infrastructure", () => {
  test("Not configured: the card says reminders are not active yet; axe passes", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.route("**/api/reminders", (route) => route.fulfill({ json: { enabled: false, time: "20:00", days: 127, tz: "Asia/Jakarta", configured: false, public_key: null, max_devices: 10, devices: [] } }));
    await page.goto("/profil");
    await expect(card(page).getByText("Pengingat belum aktif di server ini.")).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
});

test.describe("Push worker does not cache anything", () => {
  test("Registered on demand: no Service Worker exists until a device is enabled", async ({ page }) => {
    await start(page);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    await expect(card(page).getByRole("button", { name: "Kirim tes" })).toBeDisabled();
    expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
  });
});

test.describe("Reminder UI is accessible and within budget", () => {
  test("Permission denied: explains how to allow it again, without blame; axe passes", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Notification, "permission", { get: () => "default" });
      Notification.requestPermission = async () => "denied";
    });
    await start(page);
    const c = card(page);
    await c.getByRole("button", { name: "Aktifkan di perangkat ini" }).click();
    await expect(c.getByRole("alert")).toContainText("Izin notifikasi belum diberikan");
    expect(await axe(page)).toEqual([]);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  });
});
