import { expect, test, type Page } from "@playwright/test";
import { fillAccount, NOW, settle, signUp } from "./helpers";

/** The same pictures under another host zone would only cost time. */
test.skip(process.env.TZ === "UTC", "pictures are taken once");

const SCREENS = { catat: "/", riwayat: "/riwayat", ringkasan: "/ringkasan", langganan: "/langganan", profil: "/profil" };
const SIZES = [[360, 740], [390, 844], [768, 1024], [1280, 800]] as const;

async function shoot(page: Page, state: string, ready: () => Promise<void>, only = Object.keys(SCREENS)) {
  for (const [name, path] of Object.entries(SCREENS).filter(([n]) => only.includes(n))) {
    await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
    await page.goto(path);
    await ready();
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150); // charts and columns follow the new width
      if (state === "terisi") await walk(page);
      if (state !== "memuat") await settle(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`).toBe(true);
      await page.screenshot({ path: `screens/${name}-${state}-${width}x${height}.png`, fullPage: true, animations: state === "memuat" ? "allow" : "disabled", caret: "hide" });
    }
  }
}

/** Charts draw themselves when they come into view, so everything is passed once. */
async function walk(page: Page) {
  for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 500) {
    await page.evaluate((to) => scrollTo(0, to), y);
    await page.waitForTimeout(60);
  }
  await expect(page.locator('main [data-phase="hidden"]')).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 0));
}

const loaded = async (page: Page) => {
  await expect(page.locator("main:not([aria-busy]) h1")).toBeVisible();
  await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
  await page.waitForLoadState("networkidle");
};

test.describe("Every screen can be reviewed as a picture", () => {
  test("Filled, then error", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await fillAccount(page);
    await shoot(page, "terisi", () => loaded(page));
    const fail = (what: string) => page.route((u) => u.pathname === `/api/${what}`, (r) => r.fulfill({ status: 500, body: "{}" }));
    await fail("entries");
    await shoot(page, "galat", () => expect(page.locator("main").getByRole("alert").first()).toBeVisible(), ["riwayat", "ringkasan", "langganan"]);
    await fail("vault");
    await shoot(page, "galat", () => expect(page.getByRole("heading", { name: "Belum bisa dibuka" })).toBeVisible(), ["catat", "profil"]);
  });

  test("Empty, then loading", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await shoot(page, "kosong", () => loaded(page));
    await page.route("**/api/**", () => undefined);
    await shoot(page, "memuat", () => expect(page.locator("main[aria-busy]")).toBeVisible());
  });
});
