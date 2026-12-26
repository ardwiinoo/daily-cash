import { expect, test, type Page } from "@playwright/test";
import { axe, fillAccount, finger, openCatat, settle, signUp, typeAmount } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const SCREENS = ["Ringkasan", "Riwayat", "Langganan"] as const;
const go = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
  await page.waitForLoadState("networkidle");
};
/** Everything in the page that a person or a screen reader could meet, also inside closed lists. */
const amounts = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll("main, main *, [role=status]")];
    const texts = all.flatMap((e) => [e.tagName === "MAIN" ? e.textContent! : "", ...["aria-label", "aria-valuetext", "title", "data-now"].map((a) => e.getAttribute(a) ?? "")]);
    return texts.flatMap((t) => t.match(/Rp\s?\d[\d.]*|\d{1,3}(?:\.\d{3})+/g) ?? []);
  });
const hide = (page: Page) => page.getByRole("button", { name: "Sembunyikan nominal" });
const show = (page: Page) => page.getByRole("button", { name: "Tampilkan nominal" });

test.describe("Amounts can be hidden with one tap", () => {
  test("Hidden on the three screens, without a request or a moved page, also after opening the app again; shown again by a second tap", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page);
    await fillAccount(page);
    await go(page, "Ringkasan");
    // Charts and the projection load when they come near.
    expect((await amounts(page)).length).toBeGreaterThan(10);
    const sent: string[] = [];
    page.on("request", (r) => sent.push(r.url()));
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await height();
    const box = (await hide(page).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await hide(page).focus();
    await page.keyboard.press("Enter");
    await expect(show(page)).toBeFocused();
    expect(await amounts(page)).toEqual([]);
    expect(await height()).toBe(before);
    expect(sent).toEqual([]);
    await expect(page.locator("main")).not.toContainText("(kurang)");

    for (const name of SCREENS) {
      await go(page, name);
      if (name === "Langganan") {
        await page.locator("#pj-h").scrollIntoViewIfNeeded();
        await expect(page.getByRole("slider", { name: "Perkiraan saldo" })).toBeVisible();
        await expect(page.locator('main path[class*="zero"]')).toHaveCount(0);
      }
      expect(await amounts(page), name).toEqual([]);
      await expect(page.locator("main")).toContainText("Rp •••••");
      expect(await axe(page), name).toEqual([]);
      if (process.env.TZ !== "UTC") await page.screenshot({ path: `screens/${name.toLowerCase()}-tersembunyi-390x844.png`, fullPage: true, animations: "disabled" });
    }

    await go(page, "Ringkasan");
    const bars = page.getByRole("slider", { name: "Pengeluaran per hari" });
    await bars.scrollIntoViewIfNeeded();
    const b = (await bars.boundingBox())!;
    await page.touchscreen.tap(b.x + (b.width * 4.5) / 31, b.y + b.height / 2);
    await expect(page.getByText("5 Desember: Rp •••••")).toBeVisible();
    await expect(bars).toHaveAttribute("aria-valuetext", "5 Desember: nominal disembunyikan");

    // Opened again: no amount is in the page at any moment while it starts. (The skeleton holds its places with zeros.)
    await page.addInitScript(() => {
      const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
      new MutationObserver(() => seen.push(...(document.querySelector("main:not([aria-busy])")?.textContent?.match(/Rp\s?[\d.]*[1-9][\d.]*/g) ?? []))).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
    });
    await page.reload();
    await expect(show(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
    await show(page).click();
    expect((await amounts(page)).length).toBeGreaterThan(10);
  });
});

test.describe("Typing stays visible; hidden also means hidden for a screen reader", () => {
  test("The sheet shows its amount, the list, the swipe actions, and the question before deleting do not", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await go(page, "Riwayat");
    await hide(page).click();
    const row = page.locator("main section li", { hasText: "catatan 12" });
    await row.getByRole("button").first().click();
    const sheet = page.getByRole("dialog", { name: "Ubah catatan" });
    await expect(sheet.getByLabel("Nominal (Rp)")).toHaveValue("12000");
    await expect(sheet.getByText("Rp 12.000")).toBeVisible();
    expect(await amounts(page)).toHaveLength(await sheet.evaluate((d) => (d.closest("main") ? (d.textContent!.match(/Rp\s?\d[\d.]*/g) ?? []).length : 0)));
    await sheet.getByRole("button", { name: "Hapus" }).click();
    const ask = page.getByRole("dialog", { name: "Hapus catatan ini?" });
    await expect(ask).toContainText("Rp •••••");
    await expect(ask).not.toContainText("12.000");
    await ask.getByRole("button", { name: "Tidak jadi" }).click();
    await sheet.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(sheet).toHaveCount(0);

    await row.scrollIntoViewIfNeeded();
    await settle(page);
    const b = (await row.boundingBox())!;
    await (await finger(page)).drag({ x: b.x + b.width - 12, y: b.y + b.height / 2 }, { x: b.x + b.width - 140, y: b.y + b.height / 2 });
    await settle(page);
    await expect(page.getByRole("button", { name: /^Hapus .* nominal disembunyikan$/ })).toBeVisible();
    expect(await amounts(page)).toEqual([]);

    await openCatat(page);
    await typeAmount(page, "15000");
    await expect(page.getByTestId("amount")).toContainText("Rp 15.000");
  });
});
