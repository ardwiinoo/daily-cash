import { expect, test, type Page } from "@playwright/test";
import { axe, db, guide, newDevice, register, signIn, signUp, skipGuide, spoofIp, typeAmount } from "./helpers";

const dialog = (page: Page) => page.locator("dialog[open]");
const pad = (page: Page) => page.getByRole("group", { name: "Papan angka" });
/** Opens Catat and gives the guide time to open by itself. */
async function staysClosed(page: Page) {
  await page.goto("/");
  await expect(pad(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(dialog(page)).toHaveCount(0);
}

test.describe("The guide appears once", () => {
  test("New account: opens at step 1; Interrupted: opens again at step 1; Not again after closing, also on a second device", async ({ page, browser }) => {
    const words = await register(page);
    await expect(guide(page)).toBeVisible();
    await expect(page.getByText("Langkah 1 dari 4")).toBeVisible();
    await dialog(page).getByRole("button", { name: "Lanjut" }).click();
    await expect(page.getByText("Langkah 2 dari 4")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Langkah 1 dari 4")).toBeVisible();
    await skipGuide(page);
    await typeAmount(page, "7");
    await expect(page.getByTestId("amount")).toContainText("Rp 7");
    await staysClosed(page);
    const device = await newDevice(browser);
    const second = await device.newPage();
    await signIn(second, words);
    await staysClosed(second);
    await device.close();
  });

  test("Other screens: the guide waits for Catat, which is also how an account from before this release meets it", async ({ page }) => {
    await register(page); // a vault without the seen state, exactly like an older account's
    await expect(guide(page)).toBeVisible();
    await page.goto("/riwayat");
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("link", { name: "Catat sekarang" }).click();
    await expect(guide(page)).toBeVisible();
  });

  test("After deleting all data the guide stays closed", async ({ page }) => {
    await signUp(page);
    await page.getByRole("button", { name: "Hapus semua data" }).click();
    await dialog(page).getByRole("textbox").fill("HAPUS");
    await dialog(page).getByRole("button", { name: /Hapus/ }).click();
    await expect(page.getByRole("status")).toContainText("Semua data sudah dihapus.");
    await staysClosed(page);
  });
});

test.describe("The guide can be left at any time", () => {
  test("Through to the end with the keyboard only; axe and touch targets pass on each step; focus stays inside", async ({ page }) => {
    await register(page);
    await expect(guide(page)).toBeVisible();
    for (const [i, title] of ["Catat dalam beberapa ketukan", "Langganan tidak langsung memotong", "Target dan jatah harian", "Jaga frasamu"].entries()) {
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      await expect(page.getByText(`Langkah ${i + 1} dari 4`)).toBeVisible();
      expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(title);
      expect(await axe(page), title).toEqual([]);
      for (const b of await dialog(page).getByRole("button").all()) {
        const r = (await b.boundingBox())!;
        expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
      }
      const go = i < 3 ? "Lanjut" : "Mulai mencatat";
      for (let n = 0; n < 6; n++) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() => ({ text: document.activeElement?.textContent, outside: document.activeElement !== document.body && !document.activeElement?.closest("dialog") }));
        expect(at.outside).toBe(false);
        if (at.text === go) break;
      }
      await page.keyboard.press("Enter");
    }
    await expect(dialog(page)).toHaveCount(0);
    await typeAmount(page, "5");
    await expect(page.getByTestId("amount")).toContainText("Rp 5");
  });

  test("Esc closes it, and it counts as seen", async ({ page }) => {
    await register(page);
    await expect(guide(page)).toBeVisible();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await saved;
    await staysClosed(page);
  });
});

test.describe("The guide can be opened again", () => {
  test("From Profil, offline too once loaded; focus returns to the button", async ({ page, context }) => {
    await signUp(page);
    const button = page.getByRole("button", { name: "Lihat panduan" });
    await button.click();
    await expect(page.getByText("Langkah 1 dari 4")).toBeVisible();
    await dialog(page).getByRole("button", { name: "Lewati" }).click();
    await expect(button).toBeFocused();
    await context.setOffline(true);
    await button.click();
    await expect(page.getByText("Langkah 1 dari 4")).toBeVisible();
  });

  test("Its code cannot be loaded: a gentle answer instead of an error page", async ({ page, context }) => {
    await signUp(page);
    await page.reload(); // forget the code loaded after sign-up
    await expect(page.getByRole("button", { name: "Simpan pengingat" })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "Lihat panduan" }).click();
    await expect(page.getByRole("status")).toContainText("Panduan belum bisa dimuat.");
    await expect(page.getByRole("heading", { name: "Profil", level: 1 })).toBeVisible();
  });
});

test.describe("The seen state is private", () => {
  test("Nothing readable on the server: neither request bodies, addresses, headers, nor the database name the guide", async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (r) => r.url().includes("/api/") && sent.push(r.url() + JSON.stringify(r.headers()) + (r.postData() ?? "")));
    await register(page);
    await skipGuide(page);
    expect(sent.some((s) => s.includes("/api/vault") && s.includes("expected_version"))).toBe(true);
    for (const s of sent) expect(s).not.toMatch(/guide|panduan|prefs/i);
    const hits = await db(async (c) => {
      const out: string[] = [];
      for (const t of ["users", "sessions", "vault", "entries"])
        for (const row of (await c.query(`select * from ${t}`)).rows)
          for (const [col, val] of Object.entries(row)) if (/guide|panduan|prefs/i.test(Buffer.isBuffer(val) ? val.toString("latin1") : String(val))) out.push(`${t}.${col}`);
      return out;
    });
    expect(hits).toEqual([]);
  });
});

test.describe("The seen state survives being offline", () => {
  test("Closed offline: stays closed after a reload online, and the vault then knows", async ({ page, context, browser }) => {
    const words = await register(page);
    await expect(guide(page)).toBeVisible();
    await context.setOffline(true);
    await dialog(page).getByRole("button", { name: "Lewati" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT" && r.ok());
    await context.setOffline(false);
    await page.goto("/");
    await saved;
    await expect(pad(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    const device = await newDevice(browser);
    const second = await device.newPage();
    await signIn(second, words);
    await staysClosed(second);
    await device.close();
  });

  test("Another account on the same device gets its own guide", async ({ page }) => {
    await signUp(page);
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.waitForURL(/masuk/);
    await spoofIp(page);
    await register(page);
    await expect(guide(page)).toBeVisible();
  });
});
