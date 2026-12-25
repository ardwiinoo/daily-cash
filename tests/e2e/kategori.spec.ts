import { expect, test, type Page } from "@playwright/test";
import { addCategory, axe, finger, newDevice, openCatat, record, settle, signIn, signUp } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const settings = async (page: Page) => {
  await page.getByRole("button", { name: "Kelola kategori" }).click();
  const d = page.getByRole("dialog", { name: "Kategori", exact: true });
  await expect(d).toBeVisible();
  await settle(page);
  return d;
};
const list = (page: Page) => page.getByRole("list", { name: "Pengeluaran", exact: true }).getByRole("listitem");
const tiles = (page: Page) => page.getByRole("group", { name: "Kategori", exact: true }).getByRole("button");
const FIRST = ["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya"];
const puts = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => r.method() === "PUT" && r.url().endsWith("/api/vault") && seen.push(r.postData() ?? ""));
  return seen;
};
const middle = async (page: Page, name: string) => {
  const b = (await page.getByRole("button", { name: `Geser ${name}`, exact: true }).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test.describe("Icon and color can be chosen", () => {
  test("Change the look: search, choose, save; shown on every screen and on another device; private; axe passes", async ({ page, browser }) => {
    const words = await signUp(page);
    await openCatat(page);
    const urls: string[] = [];
    const bodies: string[] = [];
    page.on("request", (r) => { urls.push(r.url()); bodies.push(r.postData() ?? ""); });
    const d = await settings(page);
    await d.getByRole("button", { name: "Ubah Makan" }).click();
    const form = page.getByRole("dialog", { name: "Ubah kategori" });
    await form.getByLabel("Cari ikon").fill("bensin");
    await expect(form.getByRole("button", { name: "Pompa bensin" })).toBeVisible();
    await form.getByLabel("Cari ikon").fill("qwerty");
    await expect(form.getByRole("status")).toContainText("Belum ada ikon");
    await form.getByLabel("Cari ikon").fill("KOPI");
    await form.getByRole("button", { name: "Cangkir kopi" }).focus();
    await page.keyboard.press("Enter");
    await form.getByRole("button", { name: "Persik" }).focus();
    await page.keyboard.press("Space");
    await expect(form.getByRole("button", { name: "Persik" })).toHaveAttribute("aria-pressed", "true");
    expect(await axe(page)).toEqual([]);
    await form.getByRole("button", { name: "Simpan" }).click();
    await expect(form).toHaveCount(0);
    await d.getByRole("button", { name: "Selesai" }).click();
    await record(page, { amount: "7000", category: "Makan" });
    const look = (p: Page) => p.locator('main span[data-icon="coffee"][data-tone="persik"]').first();
    await expect(look(page)).toBeVisible();
    for (const path of ["/riwayat", "/ringkasan"]) {
      await page.goto(path);
      await expect(look(page)).toBeVisible();
    }
    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await openCatat(second);
    await expect(look(second)).toBeVisible();
    await other.close();
    expect(urls.filter((u) => /kopi|bensin|qwerty/i.test(u) || new URL(u).origin !== "http://127.0.0.1:3003")).toEqual([]);
    expect(bodies.filter((b) => /coffee|persik|kopi/i.test(b))).toEqual([]);
  });

  test("Every category has an icon and a color: opening an account writes nothing, and a button is read by its name only", async ({ page }) => {
    await signUp(page);
    const seen = puts(page);
    await openCatat(page);
    await expect(page.locator('main span[data-icon="utensils"]')).toBeVisible();
    await expect(tiles(page).first()).toHaveAccessibleName("Makan");
    await expect(tiles(page).first()).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    expect(seen).toEqual([]);
  });

  test("Icon code fails to load: an entry can still be recorded and no error screen appears", async ({ page }) => {
    await signUp(page);
    let blocked = 0;
    await page.route("**/_next/static/chunks/*.js", async (r) => {
      const res = await r.fetch();
      const text = await res.text();
      if (!text.includes("cooking-pot") || text.length > 60_000) return r.fulfill({ response: res, body: text });
      blocked++;
      return r.abort();
    });
    await openCatat(page);
    await record(page, { amount: "5000", category: "Transport" });
    expect(blocked).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { name: "Belum bisa dibuka" })).toHaveCount(0);
  });

  test("Slow save: tapped three times, one write, the button says it works and keeps its width", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const d = await settings(page);
    await d.getByRole("button", { name: "Tambah kategori" }).click();
    const form = page.getByRole("dialog", { name: "Tambah kategori" });
    await form.getByLabel("Nama").fill("Kopi");
    const seen = puts(page);
    await page.route("**/api/vault", async (r) => {
      if (r.request().method() === "PUT") await new Promise((res) => setTimeout(res, 2000));
      await r.continue();
    });
    const save = form.getByRole("button", { name: "Simpan" });
    await settle(page);
    const before = (await save.boundingBox())!.width;
    for (let i = 0; i < 3; i++) await save.click({ force: true });
    await expect(save).toHaveAttribute("aria-busy", "true");
    await expect(form.getByText("Sedang diproses").first()).toBeAttached();
    expect((await save.boundingBox())!.width).toBe(before);
    await expect(form).toHaveCount(0);
    expect(seen).toHaveLength(1);
  });
});

test.describe("Order", () => {
  test("Drag over several places: others make room, one write, and Catat follows", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const d = await settings(page);
    const seen = puts(page);
    const f = await finger(page);
    const [from, to] = [await middle(page, "Hiburan"), await middle(page, "Makan")];
    await f.drag(from, { x: from.x, y: to.y - 4 }, 12, false);
    await expect.poll(() => list(page).first().evaluate((e) => (e as HTMLElement).style.transform)).toContain("translateY(100%)");
    await f.up();
    const next = ["Hiburan", "Makan", "Transport", "Belanja", "Tagihan", "Kesehatan", "Lainnya"];
    await expect(list(page)).toHaveText(next);
    await expect.poll(() => seen.length).toBe(1);
    await page.waitForTimeout(400);
    expect(seen).toHaveLength(1);
    await expect(list(page)).toHaveText(next);
    await d.getByRole("button", { name: "Selesai" }).click();
    await expect(tiles(page).first()).toHaveText("Hiburan");
  });

  test("List longer than the screen: holding at the edge scrolls on", async ({ page }) => {
    await signUp(page);
    await page.setViewportSize({ width: 360, height: 560 });
    await openCatat(page);
    const d = await settings(page);
    const area = d.locator("[data-scroll]");
    const b = (await area.boundingBox())!;
    const f = await finger(page);
    const from = await middle(page, "Makan");
    await f.drag(from, { x: from.x, y: b.y + b.height - 10 }, 10, false);
    await expect.poll(() => area.evaluate((e) => e.scrollTop)).toBeGreaterThan(60);
    await f.up();
    await expect(list(page).first()).not.toHaveText("Makan");
  });

  test("Saving fails: the old order comes back with a gentle message", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const d = await settings(page);
    await page.route("**/api/vault", (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
    const [from, to] = [await middle(page, "Belanja"), await middle(page, "Makan")];
    await (await finger(page)).drag(from, { x: from.x, y: to.y });
    await expect(d.getByRole("alert")).toBeVisible();
    await expect(list(page)).toHaveText(FIRST);
  });

  test("Keyboard access: pick up, move, put down, and cancel are announced; the buttons in the details move too", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const d = await settings(page);
    const grip = d.getByRole("button", { name: "Geser Belanja" });
    await grip.focus();
    await page.keyboard.press("Space");
    await expect(d.getByText("Belanja dipegang, urutan 3 dari 7.")).toBeAttached();
    await page.keyboard.press("ArrowUp");
    await expect(d.getByText("Urutan 2 dari 7.", { exact: true })).toBeAttached();
    await page.keyboard.press("Escape");
    await expect(d).toBeVisible();
    await expect(list(page)).toHaveText(FIRST);
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    await expect(d.getByText("Belanja ditaruh di urutan 2 dari 7.")).toBeAttached();
    await expect(list(page).nth(1)).toHaveText("Belanja");
    await expect(grip).toBeFocused();
    await expect(d.getByRole("button", { name: "Tambah kategori" })).toBeEnabled();
    await d.getByRole("button", { name: "Ubah Belanja" }).press("Enter");
    const up = page.getByRole("dialog", { name: "Ubah kategori" }).getByRole("button", { name: "Pindah ke atas" });
    await expect(up).toBeEnabled(); // the drop before it has been saved
    await up.press("Enter");
    await expect(page.locator('ul[aria-label="Pengeluaran"] > li').first()).toHaveText("Belanja");
  });

  test("Changed on another device: the move keeps the category that was added there", async ({ page, browser }) => {
    const words = await signUp(page);
    await openCatat(page);
    const d = await settings(page);
    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await openCatat(second);
    await second.getByRole("button", { name: "Kelola kategori" }).click();
    await addCategory(second, "Pulsa");
    await other.close();
    const [from, to] = [await middle(page, "Transport"), await middle(page, "Makan")];
    await (await finger(page)).drag(from, { x: from.x, y: to.y - 4 });
    await expect(list(page)).toHaveText(["Transport", "Makan", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya", "Pulsa"]);
    await expect(d.getByRole("alert")).toHaveCount(0);
  });
});
