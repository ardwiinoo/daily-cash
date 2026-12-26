import { expect, test, type Page } from "@playwright/test";
import { addCategory, axe, fillAccount, NOW, noSideways, openCatat, openSettings, record, settle, signUp, typeAmount, unfold, writeNote } from "./helpers";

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
  const save = page.getByRole("button", { name: "Simpan", exact: true });
  const parts = [page.getByTestId("amount"), page.getByRole("group", { name: "Kategori", exact: true }), page.getByRole("button", { name: /^Tanggal: / }), page.getByRole("button", { name: "Tambah catatan" }), ...(await pad.all()), save];
  const last = (await pad.last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await save.boundingBox())!.y); // not behind it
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
  test("Everything in view at 320x640, 360x740 and 390x844, and few taps", async ({ page }) => {
    await signUp(page);
    for (const [width, height] of [[320, 640], [360, 740], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await openCatat(page);
      await inView(page);
    }
    // Digits, one tap on the category, one on Simpan: nothing else is needed for an expense of today.
    await record(page, { amount: "9", category: "Transport" });
  });

  test("Many categories: Semua unfolds the full list and the choice shows in the folded row; a small window keeps Simpan above the bar", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await openCatat(page);
    await openSettings(page);
    for (let i = 1; i <= 13; i++) await addCategory(page, `Tambahan ${i}`);
    await page.getByRole("dialog", { name: "Kategori", exact: true }).getByRole("button", { name: "Selesai" }).click();
    await page.getByRole("button", { name: "Tutup kategori" }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await inView(page);
    const tiles = page.getByRole("group", { name: "Kategori", exact: true }).getByRole("button");
    await expect(tiles).toHaveText(["Makan", "Transport", "Belanja", "Semua kategori"]);
    await tiles.last().click();
    await expect(tiles).toHaveCount(22); // 20 categories, "Tutup", and "Kelola"
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await tiles.filter({ hasText: "Tambahan 12" }).click();
    await expect(tiles).toHaveText(["Makan", "Transport", "Tambahan 12", "Semua kategori"]);
    await expect(tiles.last()).toBeFocused();
    await expect(tiles.filter({ hasText: "Tambahan 12" })).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 360, height: 560 });
    const save = (await page.getByRole("button", { name: "Simpan", exact: true }).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual((await nav(page).boundingBox())!.y);
  });
});

test.describe("Choices on Catat unfold in place", () => {
  test("Keyboard only, one at a time, nothing typed is lost, axe at 320 px, and pictures", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await signUp(page);
    await openCatat(page);
    await typeAmount(page, "45");
    const shot = async (name: string) => {
      expect(await axe(page), name).toEqual([]);
      expect(await noSideways(page), name).toBe(true);
      await page.screenshot({ path: `screens/catat-${name}-320x640.png` });
    };
    const place = () => page.getByTestId("amount").evaluate((e) => e.getBoundingClientRect().top + scrollY);
    await settle(page);
    const amount = await place();
    await shot("terlipat");
    const all = page.getByRole("button", { name: /^(Semua|Tutup) kategori$/ });
    const date = page.getByRole("button", { name: /^Tanggal: / });
    await all.focus();
    await page.keyboard.press("Enter");
    await expect(all).toHaveAttribute("aria-expanded", "true");
    await shot("kategori");
    await date.press("Enter");
    await expect(date).toHaveAttribute("aria-expanded", "true");
    await expect(all).toHaveAttribute("aria-expanded", "false");
    await shot("tanggal");
    await page.getByRole("button", { name: "Kemarin", exact: true }).press("Enter");
    await expect(date).toBeFocused();
    await expect(date).toHaveText("Tanggal: Kemarin");
    await all.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space"); // the first of the others
    await expect(all).toBeFocused();
    await expect(page.getByRole("button", { name: "Tagihan", exact: true })).toHaveAttribute("aria-pressed", "true");
    await writeNote(page, "bakso pak joko di ujung jalan dekat stasiun");
    await shot("catatan");
    await page.keyboard.press("Enter");
    await shot("terisi");
    await expect(page.getByTestId("amount")).toContainText("Rp 45");
    expect(await place()).toBe(amount);
    await page.evaluate(() => scrollTo(0, 0));
    for (const [width, height] of [[360, 740], [390, 844], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: `screens/catat-terisi-${width}x${height}.png` });
    }
  });

  test("Nothing moves with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signUp(page);
    await openCatat(page);
    await page.evaluate(() => {
      const w = window as unknown as { __n: number };
      w.__n = 0;
      document.addEventListener("animationstart", () => w.__n++, true);
    });
    for (const part of ["Kategori", "Tanggal", "Catatan"] as const) await unfold(page, part);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as unknown as { __n: number }).__n)).toBe(0);
  });
});
