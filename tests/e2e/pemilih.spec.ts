import { expect, test } from "@playwright/test";
import { axe, fillAccount, NOW, pickDate, signUp } from "./helpers";

test.use({ viewport: { width: 320, height: 700 } });

test.describe("Riwayat has a filter sheet", () => {
  test("Filter by category, a range that cannot contradict itself, remove one filter; axe passes on every picker", async ({ page }) => {
    test.setTimeout(60_000);
    await signUp(page);
    await fillAccount(page);
    await page.goto("/riwayat");
    await page.getByRole("button", { name: "Filter" }).click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    expect(await axe(page)).toEqual([]);
    await sheet.getByRole("button", { name: /^Kategori/ }).click();
    const list = page.getByRole("listbox", { name: "Kategori" });
    await expect(list.getByRole("option", { name: "Semua kategori" })).toBeFocused();
    expect(await axe(page)).toEqual([]);
    await list.getByRole("option", { name: "Makan" }).click();
    await expect(sheet.getByRole("button", { name: "Kategori Makan" })).toBeFocused();
    await pickDate(sheet, "Dari tanggal", "2026-12-10");
    await sheet.getByRole("button", { name: /^Sampai tanggal/ }).click();
    const cal = page.getByRole("dialog", { name: "Sampai tanggal" });
    await expect(cal.getByRole("button", { name: "Rabu, 9 Desember 2026" })).toBeDisabled();
    await expect(cal.getByRole("button", { name: "Kamis, 10 Desember 2026" })).toBeEnabled();
    const day = (await cal.getByRole("button", { name: "Kamis, 10 Desember 2026" }).boundingBox())!;
    expect(Math.min(day.width, day.height)).toBeGreaterThanOrEqual(44);
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape"); // closes the calendar only
    await expect(cal).toBeHidden();
    await expect(sheet.getByRole("button", { name: /^Sampai tanggal/ })).toBeFocused();
    await sheet.getByRole("button", { name: "Lihat hasil" }).click();
    await expect(page.getByRole("button", { name: "Filter (2)" })).toBeVisible();
    await expect(page.locator("main section li button")).toHaveCount(2);
    await page.getByRole("button", { name: "Hapus filter Makan" }).click();
    await expect(page.getByRole("button", { name: "Filter (1)" })).toBeVisible();
    await expect(page.locator("main section li button")).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test.describe("The calendar works with a keyboard", () => {
  test("Esc inside another sheet closes only the calendar and keeps the date; a new date and category are saved", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await page.goto("/riwayat");
    await page.getByRole("button", { name: /catatan 24/ }).click();
    const edit = page.getByRole("dialog", { name: "Ubah catatan" });
    await edit.getByRole("button", { name: /^Tanggal/ }).click();
    await expect(page.getByRole("button", { name: "Sabtu, 12 Desember 2026" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await expect(edit).toBeVisible();
    await expect(edit.getByRole("button", { name: "Tanggal Sabtu, 12 Des 2026" })).toBeFocused();
    await expect(page.getByRole("dialog", { name: "Tanggal", exact: true, includeHidden: true })).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Sabtu, 12 Desember 2026" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(edit.getByRole("button", { name: "Tanggal Sabtu, 5 Des 2026" })).toBeVisible();
    await edit.getByRole("button", { name: /^Kategori/ }).click();
    await page.getByRole("option", { name: "Transport" }).click();
    await edit.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator("#d-2026-12-05").locator("xpath=../..").getByRole("button", { name: /Transport.*catatan 24/ })).toBeVisible();
  });
});

test.describe("Screens share one rhythm", () => {
  test("Same title on every screen: size and distance from the edges; no sideways scroll", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width: 390, height: 844 });
    const seen = new Set<string>();
    for (const p of ["/", "/riwayat", "/ringkasan", "/langganan", "/profil"]) {
      await page.goto(p);
      await expect(page.locator("main:not([aria-busy]) h1")).toBeVisible();
      seen.add(await page.locator("h1").evaluate((h) => { const r = h.getBoundingClientRect(); return [getComputedStyle(h).fontSize, r.top, r.left].join(); }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    expect(seen.size).toBe(1);
  });
});
