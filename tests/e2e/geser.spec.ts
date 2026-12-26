import { expect, test, type Page } from "@playwright/test";
import { axe, confirmDelete, db, finger, importRows, settle, signUp } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const ROWS = Array.from({ length: 14 }, (_, i) => `2026-12-${String(12 - Math.floor(i / 3)).padStart(2, "0")},keluar,Makan,${(i + 1) * 1000},uji ${String(i + 1).padStart(2, "0")}`);
const row = (page: Page, note: string) => page.locator("main section li", { hasText: note });
const actions = (page: Page) => page.getByRole("button", { name: /^(Ubah|Hapus) Makan Rp/ });
const start = async (page: Page) => {
  await signUp(page);
  await importRows(page, ROWS);
  await page.goto("/riwayat");
  await expect(row(page, "uji 01")).toBeVisible();
  await settle(page);
};
async function swipe(page: Page, note: string, dx: number, dy = 0) {
  const b = (await row(page, note).boundingBox())!;
  const from = { x: dx < 0 ? b.x + b.width - 12 : b.x + 60, y: b.y + b.height / 2 };
  await (await finger(page)).drag(from, { x: from.x + dx, y: from.y + dy });
  await settle(page);
}
const ids = (page: Page) => page.evaluate(async () => (await (await fetch("/api/auth/session")).json()).user_id as string).then((u) => db(async (c) => (await c.query("select id::text as id from entries where user_id = $1 order by 1", [u])).rows.map((r) => r.id as string)));

test.describe("Quick actions by swiping", () => {
  test("Delete and undo: the same entry comes back under the same id", async ({ page }) => {
    await start(page);
    const before = await ids(page);
    const text = await row(page, "uji 02").textContent();
    await swipe(page, "uji 02", -120);
    await expect(actions(page)).toHaveCount(2);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Hapus Makan Rp 2.000" }).tap();
    await expect(page.getByRole("dialog", { name: "Hapus catatan ini?" })).toContainText("Rp 2.000");
    await expect(row(page, "uji 02")).toHaveCount(1);
    await confirmDelete(page);
    await expect(row(page, "uji 02")).toHaveCount(0);
    await expect.poll(async () => (await ids(page)).length).toBe(before.length - 1);
    await page.getByRole("button", { name: "Urungkan" }).tap();
    await expect(row(page, "uji 02")).toHaveText(text!);
    await expect.poll(() => ids(page)).toEqual(before);
  });

  test("Long swipe deletes nothing; one at a time; closes by a tap, by scrolling, and by swiping back; Ubah opens the entry", async ({ page }) => {
    await start(page);
    await swipe(page, "uji 01", -340);
    await expect(actions(page)).toHaveCount(2);
    await expect(page.locator("main section li")).toHaveCount(14);
    await swipe(page, "uji 02", -120);
    await expect(actions(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Hapus Makan Rp 2.000" })).toBeVisible();
    await swipe(page, "uji 02", 120);
    await expect(actions(page)).toHaveCount(0);

    await swipe(page, "uji 02", -120);
    const open = (await row(page, "uji 02").boundingBox())!;
    await page.touchscreen.tap(open.x + 30, open.y + open.height / 2); // the open row itself: only closes
    await expect(actions(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await swipe(page, "uji 02", -120);
    await page.evaluate(() => scrollBy(0, 60));
    await expect(actions(page)).toHaveCount(0);

    await swipe(page, "uji 03", -20); // too little
    await expect(actions(page)).toHaveCount(0);
    await swipe(page, "uji 03", -120);
    await page.getByRole("button", { name: "Ubah Makan Rp 3.000" }).tap();
    await expect(page.getByRole("dialog", { name: "Ubah catatan" }).getByLabel("Nominal (Rp)")).toHaveValue("3000");
  });

  test("Scrolling the list opens no row; without a swipe each entry is one stop and a tap opens it", async ({ page }) => {
    await start(page);
    await swipe(page, "uji 05", -30, -250);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(80);
    await expect(actions(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("main section li button")).toHaveCount(14);
    await swipe(page, "uji 06", -120); // used and closed again: still one stop
    await swipe(page, "uji 06", 120);
    const shown = await page.locator("main section li").evaluateAll((els) => els.map((e) => e.textContent!.replace("UbahHapus", "")));
    await page.locator("main section li button").first().focus();
    for (const text of shown) {
      expect(await page.evaluate(() => document.activeElement!.textContent)).toBe(text);
      await page.keyboard.press("Tab");
    }
    await row(page, "uji 05").getByRole("button").tap();
    await expect(page.getByRole("dialog", { name: "Ubah catatan" }).getByRole("button", { name: "Hapus" })).toBeVisible();
  });

  test("Offline: the entry disappears at once and is deleted when the connection returns", async ({ page, context }) => {
    await start(page);
    const before = await ids(page);
    await context.setOffline(true);
    await swipe(page, "uji 01", -120);
    await page.getByRole("button", { name: "Hapus Makan Rp 1.000" }).tap();
    await confirmDelete(page);
    await expect(row(page, "uji 01")).toHaveCount(0);
    await context.setOffline(false);
    await expect.poll(async () => (await ids(page)).length, { timeout: 15_000 }).toBe(before.length - 1);
  });
});
