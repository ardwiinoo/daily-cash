import { expect, test, type Page } from "@playwright/test";
import { addCategory, fillAccount, NOW, noSideways, openCatat, record, settle, signUp, typeAmount } from "./helpers";

const nav = (page: Page) => page.getByRole("navigation", { name: "Navigasi utama" });
const PATHS = ["/", "/riwayat", "/ringkasan", "/langganan", "/profil"];
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.locator("main:not([aria-busy]) h1")).toBeVisible();
};
/** Everything of the form lies inside the window and above the tab bar. */
async function inView(page: Page) {
  const bar = (await nav(page).boundingBox())!.y;
  const pad = page.getByRole("group", { name: "Papan angka" }).getByRole("button");
  const parts = [page.getByTestId("amount"), page.getByRole("group", { name: "Kategori", exact: true }), page.getByRole("group", { name: "Tanggal" }), ...(await pad.all()), page.getByRole("button", { name: "Simpan", exact: true })];
  for (const p of parts) {
    const b = (await p.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(bar);
  }
  expect(await page.evaluate(() => scrollY)).toBe(0);
}

test.describe("Navigation fits the width", () => {
  test("Phone, tablet and desktop: one navigation in the same order, at the bottom or at the left; turning keeps the amount", async ({ page }) => {
    await signUp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openCatat(page);
    await typeAmount(page, "125");
    for (const [width, height] of [[390, 844], [844, 390], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(nav(page)).toHaveCount(1);
      await expect(nav(page).getByRole("link")).toHaveText(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
      await expect(nav(page).locator('[aria-current="page"]')).toHaveText("Catat");
      const b = (await nav(page).boundingBox())!;
      const main = (await page.locator("main").boundingBox())!;
      if (width < 768) expect([b.x, b.width, Math.round(b.y + b.height)]).toEqual([0, width, height]);
      else {
        expect([b.x, b.y, b.height]).toEqual([0, 0, height]);
        expect(main.x).toBeGreaterThanOrEqual(b.width);
      }
      await expect(page.getByTestId("amount")).toContainText("Rp 125");
    }
  });
});

test.describe("Content has a comfortable width", () => {
  test("No sideways scrolling, empty and filled, at six widths; two columns on a desktop", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    const sweep = async (state: string) => {
      for (const path of PATHS) {
        await ready(page, path);
        for (const width of [320, 360, 390, 768, 1024, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          expect(await noSideways(page), `${path} ${state} ${width}`).toBe(true);
        }
      }
    };
    await sweep("empty");
    await fillAccount(page);
    await sweep("filled");
    await ready(page, "/ringkasan");
    await expect(page.getByRole("region", { name: "Pengeluaran harian" })).toBeVisible();
    await settle(page);
    const box = async (name: string) => (await page.getByRole("region", { name }).boundingBox())!;
    const [left, right] = [await box("Bulan ini dalam angka"), await box("Pengeluaran harian")];
    expect(right.x).toBeGreaterThan(left.x + left.width);
    expect(Math.abs(right.y - left.y)).toBeLessThan(2);
    expect(right.x + right.width - left.x).toBeLessThanOrEqual(1080);
    await ready(page, "/riwayat");
    const [search, day] = [(await page.getByLabel("Cari catatan").boundingBox())!, await box("Hari ini")];
    expect(day.x).toBeGreaterThan(search.x + search.width);
    // Focus goes through the left column first.
    await page.getByLabel("Cari catatan").focus();
    const xs: number[] = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      xs.push(await page.evaluate(() => document.activeElement!.getBoundingClientRect().x));
    }
    const first = xs.findIndex((x) => x >= day.x);
    expect(first).toBeGreaterThan(0);
    expect(xs.slice(first).every((x) => x >= day.x)).toBe(true);
  });
});

test.describe("Catat fits one phone screen", () => {
  test("Everything in view at 360x740 and 390x844, and few taps", async ({ page }) => {
    await signUp(page);
    for (const [width, height] of [[360, 740], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await openCatat(page);
      await inView(page);
    }
    // Digits, one tap on the category, one on Simpan: nothing else is needed for an expense of today.
    await record(page, { amount: "9", category: "Transport" });
  });

  test("Many categories: Semua opens the full list and the choice shows on the form; a small window keeps Simpan above the bar", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await openCatat(page);
    await page.getByRole("button", { name: "Kelola kategori" }).click();
    for (let i = 1; i <= 13; i++) await addCategory(page, `Tambahan ${i}`);
    await page.getByRole("dialog", { name: "Kategori", exact: true }).getByRole("button", { name: "Selesai" }).click();
    await inView(page);
    const tiles = page.getByRole("group", { name: "Kategori", exact: true }).getByRole("button");
    await expect(tiles).toHaveText(["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya", "Semua kategori"]);
    await tiles.last().click();
    const all = page.getByRole("dialog", { name: "Pilih kategori" });
    await expect(all.getByRole("group", { name: "Semua kategori" }).getByRole("button")).toHaveCount(20);
    await all.getByRole("button", { name: "Tambahan 12" }).click();
    await expect(all).toHaveCount(0);
    await expect(tiles.filter({ hasText: "Tambahan 12" })).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 360, height: 560 });
    const save = (await page.getByRole("button", { name: "Simpan", exact: true }).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual((await nav(page).boundingBox())!.y);
  });
});
