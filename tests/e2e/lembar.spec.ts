import { expect, test, type Locator, type Page } from "@playwright/test";
import { axe, fillAccount, finger, openCatat, settle, signUp, unfold } from "./helpers";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const sheet = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
async function pull(page: Page, dialog: Locator, share: number, steps = 12) {
  await expect(dialog).toBeVisible();
  await settle(page);
  const b = (await dialog.boundingBox())!;
  const from = { x: b.x + b.width / 2, y: b.y + 20 };
  await (await finger(page)).drag(from, { x: from.x, y: from.y + b.height * share }, steps);
}

test.describe("Sheets close the way people expect", () => {
  test("Small drag returns; drag to close gives the focus back; scrolled content scrolls; tap outside closes only the top one", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await unfold(page, "Kategori");
    const opener = page.getByRole("button", { name: "Kelola kategori" });
    await opener.click();
    const cats = sheet(page, "Kategori");
    await expect(cats).toBeVisible();
    await settle(page);
    const top = (await cats.boundingBox())!.y;
    await pull(page, cats, 0.05, 20);
    await settle(page);
    expect((await cats.boundingBox())!.y).toBeCloseTo(top, 0);

    // The order does not change when a finger moves over the rows; the list scrolls.
    const body = cats.locator("[data-scroll]");
    const order = await cats.getByRole("list", { name: "Pengeluaran" }).getByRole("listitem").allTextContents();
    const b = (await body.boundingBox())!;
    const f = await finger(page);
    const mid = { x: b.x + b.width / 2, y: b.y + b.height * 0.8 };
    await f.drag(mid, { x: mid.x, y: mid.y - 200 });
    const down = await body.evaluate((e) => e.scrollTop);
    expect(down).toBeGreaterThan(80);
    await page.waitForTimeout(300);
    await f.drag({ x: mid.x, y: b.y + 60 }, { x: mid.x, y: b.y + 130 });
    await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBeLessThan(down);
    expect((await cats.boundingBox())!.y).toBeCloseTo(top, 0);
    expect(await cats.getByRole("list", { name: "Pengeluaran" }).getByRole("listitem").allTextContents()).toEqual(order);

    await cats.getByRole("button", { name: "Tambah kategori" }).click();
    const form = sheet(page, "Tambah kategori");
    await expect(form).toBeVisible();
    await settle(page);
    await page.touchscreen.tap(180, 10);
    await expect(form).toHaveCount(0);
    await expect(cats).toBeVisible();
    await pull(page, cats, 0.4);
    await expect(cats).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("A quick flick closes", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await unfold(page, "Tanggal");
    await page.getByRole("button", { name: "Tanggal lain" }).click();
    const d = sheet(page, "Pilih tanggal");
    await pull(page, d, 0.2, 2);
    await expect(d).toHaveCount(0);
  });
});

test.describe("Unsaved input is protected", () => {
  test("Changed form: a drag down asks, and Lanjut mengisi keeps the name", async ({ page }) => {
    await signUp(page);
    await page.goto("/langganan");
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    const d = sheet(page, "Tambah langganan");
    await d.getByLabel("Nama").fill("Netflix");
    await pull(page, d, 0.4);
    await expect(d.getByRole("alert")).toContainText("Buang perubahan?");
    expect(await axe(page)).toEqual([]);
    await d.getByRole("button", { name: "Lanjut mengisi" }).click();
    await expect(d.getByLabel("Nama")).toHaveValue("Netflix");
  });
});

test.describe("The main action stays in reach", () => {
  test("Long form: Simpan without scrolling; keyboard open: the field and Simpan are in the visible part", async ({ page }) => {
    await signUp(page);
    await page.goto("/langganan");
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    const d = sheet(page, "Tambah langganan");
    await expect(d).toBeVisible();
    await settle(page);
    const inside = async (l: Locator, height: number) => {
      const b = (await l.boundingBox())!;
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height).toBeLessThanOrEqual(height);
    };
    expect((await d.boundingBox())!.height).toBeLessThanOrEqual(740 * 0.9 + 1);
    await inside(d.getByRole("button", { name: "Simpan" }), 740);
    await d.getByRole("button", { name: /^Berakhir/ }).scrollIntoViewIfNeeded();
    await inside(d.getByRole("button", { name: /^Berakhir/ }), 740);
    await d.getByLabel("Nama").focus();
    await page.setViewportSize({ width: 360, height: 400 });
    await page.waitForTimeout(200);
    await inside(d.getByLabel("Nama"), 400);
    await inside(d.getByRole("button", { name: "Simpan" }), 400);
    const [field, save] = [(await d.getByLabel("Nama").boundingBox())!, (await d.getByRole("button", { name: "Simpan" }).boundingBox())!];
    expect(field.y + field.height).toBeLessThanOrEqual(save.y);
  });
});

test.describe("Sheets are smooth", () => {
  test("Page behind: same place and no layout shift on a scrolled Riwayat; on a desktop a centered dialog", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await page.goto("/riwayat");
    const row = page.locator("main section li button").nth(12);
    await row.scrollIntoViewIfNeeded();
    await settle(page);
    const y = await page.evaluate(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__cls += (e as unknown as { value: number }).value; }).observe({ type: "layout-shift" });
      return scrollY;
    });
    expect(y).toBeGreaterThan(100);
    await row.click();
    const d = sheet(page, "Ubah catatan");
    await expect(d).toBeVisible();
    await settle(page);
    await page.mouse.move(180, 30);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => scrollY)).toBe(y);
    await d.getByRole("button", { name: "Tutup" }).click();
    await expect(d).toHaveCount(0);
    expect(await page.evaluate(() => [scrollY, (window as unknown as { __cls: number }).__cls])).toEqual([y, 0]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await row.click();
    await expect(d).toBeVisible();
    await settle(page);
    const b = (await d.boundingBox())!;
    expect(Math.abs(b.x + b.width / 2 - 640)).toBeLessThan(10); // the scrollbar keeps its place
    expect(Math.abs(b.y + b.height / 2 - 400)).toBeLessThan(10);
    await expect(d.getByRole("button", { name: "Tutup" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });

  test.describe("with reduced motion", () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });
    test("Reduced motion: opening and closing run no animation", async ({ page }) => {
      await signUp(page);
      await openCatat(page);
      await page.evaluate(() => {
        const w = window as unknown as { __n: number };
        w.__n = 0;
        const real = Element.prototype.animate;
        Element.prototype.animate = function (...a) { w.__n++; return real.apply(this, a); };
        document.addEventListener("animationstart", (e) => { if ((e.target as Element).closest("dialog")) w.__n++; }, true);
      });
      await unfold(page, "Tanggal");
      await page.getByRole("button", { name: "Tanggal lain" }).click();
      await expect(sheet(page, "Pilih tanggal")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet(page, "Pilih tanggal")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __n: number }).__n)).toBe(0);
    });
  });
});
