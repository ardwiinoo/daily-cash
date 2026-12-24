import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
type Page = import("@playwright/test").Page;
// Let CSS animations finish first: axe reads mid-fade colors otherwise.
const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
const axe = async (page: Page) => {
  await settle(page);
  return new AxeBuilder({ page }).withTags(TAGS).analyze();
};

test.describe("Accessible base components", () => {
  test("Axe in all states: normal, focus, disabled, error, and Sheet open", async ({ page }) => {
    await page.goto("/galeri");
    // normal (includes disabled button and field in error state)
    expect((await axe(page)).violations).toEqual([]);
    // focus
    await page.getByRole("button", { name: "Simpan" }).first().focus();
    expect((await axe(page)).violations).toEqual([]);
    // toast visible
    await page.getByRole("button", { name: "Tampilkan toast" }).click();
    await expect(page.getByRole("status")).toContainText("Tersimpan");
    expect((await axe(page)).violations).toEqual([]);
    // sheet open
    await page.getByRole("button", { name: "Buka sheet" }).click();
    await expect(page.getByRole("dialog", { name: "Contoh sheet" })).toBeVisible();
    expect((await axe(page)).violations).toEqual([]);
  });

  test("touch targets of interactive controls are at least 44px", async ({ page }) => {
    await page.goto("/galeri");
    const targets = page.locator("button:visible, input:visible, nav a");
    const n = await targets.count();
    expect(n).toBeGreaterThan(5);
    for (let i = 0; i < n; i++) {
      const box = await targets.nth(i).boundingBox();
      expect(box?.height ?? 0, `target #${i}`).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("Sheet keyboard navigation", () => {
  test("keeps focus inside the Sheet and Esc closes it and restores focus", async ({ page }) => {
    await page.goto("/galeri");
    const trigger = page.getByRole("button", { name: "Buka sheet" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Contoh sheet" });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      // A modal dialog makes the page inert: focus is in the dialog, or has left to browser
      // chrome (activeElement = body). It must never land on page content behind the dialog.
      const where = await page.evaluate(() => {
        const el = document.activeElement;
        return el === document.body || !!el?.closest("dialog");
      });
      expect(where).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe("Toast readable by screen readers", () => {
  test("lives in a role=status region, disappears by itself, and never takes focus", async ({ page }) => {
    await page.goto("/galeri");
    const trigger = page.getByRole("button", { name: "Tampilkan toast" });
    await trigger.click();
    const region = page.getByRole("status");
    await expect(region).toContainText("Tersimpan. Santai saja.");
    await expect(trigger).toBeFocused();
    await expect(region).toBeEmpty({ timeout: 8000 });
  });
});

test.describe("Reduced motion", () => {
  test("Sheet opens without a slide animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/galeri");
    await page.getByRole("button", { name: "Buka sheet" }).click();
    const name = await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName);
    expect(name).toBe("none");
  });
  test("Sheet slides when motion is allowed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/galeri");
    await page.getByRole("button", { name: "Buka sheet" }).click();
    const name = await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName);
    expect(name).not.toBe("none");
  });
});

test.describe("Five tabs", () => {
  test("renders five labelled tabs with the active one marked", async ({ page }) => {
    await page.goto("/galeri");
    const nav = page.getByRole("navigation", { name: "Navigasi utama" });
    await expect(nav.getByRole("link")).toHaveText(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
    await expect(nav.locator("[aria-current='page']")).toHaveText("Catat");
  });
});

test.describe("Viewport allows zoom", () => {
  test("viewport meta does not disable scaling", async ({ page }) => {
    await page.goto("/");
    const content = (await page.locator("meta[name=viewport]").getAttribute("content")) ?? "";
    expect(content).not.toMatch(/user-scalable\s*=\s*(no|0)/);
    expect(content).not.toMatch(/maximum-scale\s*=\s*1(\.0)?(\D|$)/);
  });
});

test.describe("Feedback without native dialogs", () => {
  test("the gallery never opens a native dialog", async ({ page }) => {
    const natives: string[] = [];
    page.on("dialog", (d) => {
      natives.push(d.type());
      void d.dismiss();
    });
    await page.goto("/galeri");
    await page.getByRole("button", { name: "Buka sheet" }).click();
    await page.keyboard.press("Escape");
    expect(natives).toEqual([]);
  });
});

test.describe("Health check", () => {
  test("is answered by the running server and is never cached", async ({ request }) => {
    const res = await request.get("/api/healthz");
    expect([200, 503]).toContain(res.status());
    expect(res.headers()["cache-control"]).toBe("no-store");
  });
});

test.describe("Test environment", () => {
  test("browser context is pinned to Asia/Jakarta and id-ID regardless of the host zone", async ({ page }) => {
    await page.goto("/");
    const env = await page.evaluate(() => ({
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: Intl.DateTimeFormat().resolvedOptions().locale,
      offset: new Date(2026, 11, 12, 12).getTimezoneOffset(),
    }));
    expect(env).toEqual({ tz: "Asia/Jakarta", locale: "id-ID", offset: -420 });
  });
});

test.describe("Numpad and undo toast", () => {
  test("Numpad keys are at least 44px, type digits, and pass axe; the undo toast works from the keyboard", async ({ page }) => {
    await page.goto("/galeri");
    const pad = page.getByRole("group", { name: "Papan angka" });
    for (const b of await pad.getByRole("button").all()) {
      const box = (await b.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await pad.getByRole("button", { name: "1", exact: true }).click();
    await pad.getByRole("button", { name: "5", exact: true }).click();
    await expect(page.getByTestId("pad-value")).toHaveText("15");
    await pad.getByRole("button", { name: "Hapus satu angka" }).click();
    await expect(page.getByTestId("pad-value")).toHaveText("1");
    await page.getByRole("button", { name: "Toast dengan urungkan" }).click();
    await page.getByRole("button", { name: "Urungkan", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Sudah diurungkan.")).toBeVisible();
    const results = await new (await import("@axe-core/playwright")).default({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
  });
});
