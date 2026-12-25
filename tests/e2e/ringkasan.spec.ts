import { expect, test, type Page } from "@playwright/test";
import { axe, db, openCatat, record, signUp } from "./helpers";

const NOW = new Date("2026-12-12T03:00:00Z"); // 10:00 on 12 December 2026 in Jakarta
const dump = () => db(async (c) => JSON.stringify((await c.query("select * from entries")).rows) + JSON.stringify((await c.query("select * from vault")).rows));

async function nav(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

async function setTarget(page: Page, total: string) {
  await page.getByRole("button", { name: "Atur target" }).click();
  const d = page.getByRole("dialog", { name: "Atur target" });
  await d.getByLabel("Target bulanan (Rp)").fill(total);
  await d.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("status")).toContainText("Target tersimpan.");
}

test.describe("Summary shows only real records", () => {
  test("Month cards total income and expenses; axe passes on empty and filled states", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.goto("/ringkasan");
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await openCatat(page);
    await record(page, { amount: "50000" });
    await record(page, { amount: "200000", type: "Masuk" });
    await nav(page, "Ringkasan");
    await expect(page.getByText("Rp 50.000").first()).toBeVisible();
    await expect(page.getByText("Rp 200.000").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pengeluaran per kategori" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    const text = await dump();
    expect(text).not.toContain("50000");
  });
});

test.describe("A target warns gently, once", () => {
  test("Crossing 80% and 100% each toast once, and not again after a reload; the target is not readable on the server", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.goto("/ringkasan");
    await setTarget(page, "100000");
    expect(await axe(page)).toEqual([]);
    await openCatat(page);
    await page.getByRole("button", { name: "Simpan", exact: true }).waitFor();
    await record(page, { amount: "85000" });
    await expect(page.getByRole("status")).toContainText("Sudah sekitar 80% dari targetmu bulan ini.");
    await record(page, { amount: "20000" });
    await expect(page.getByRole("status")).toContainText("Targetmu bulan ini sudah tercapai.");
    await page.reload();
    await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
    await record(page, { amount: "1000" });
    await expect(page.getByRole("status")).not.toContainText("targetmu");
    expect(await dump()).not.toContain("100000");
  });
});

test.describe("Summary works with the target sheet and past months", () => {
  test("Past month is labelled and axe passes on the target sheet", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.goto("/ringkasan");
    await setTarget(page, "100000");
    await page.getByRole("button", { name: "Ubah target" }).click();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Batal" }).click();
    await page.getByRole("button", { name: "Bulan sebelumnya" }).click();
    await expect(page.getByText("Memakai target sekarang.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Bulan berikutnya" })).toBeEnabled();
    expect(await axe(page)).toEqual([]);
  });

  test("Offline shows a notice instead of failing", async ({ page, context }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.goto("/ringkasan");
    await expect(page.getByRole("heading", { name: "Bulan ini dalam angka" })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "Bulan sebelumnya" }).click();
    await expect(page.getByText(/offline/i).first()).toBeVisible();
  });
});

test.describe("The breakdown reads as a list", () => {
  test("Narrow phone: names, amounts, and shares are aligned, nothing overlaps, and the total sits in the ring", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await page.goto("/profil");
    await page.getByRole("button", { name: "Impor CSV" }).click();
    const d = page.getByRole("dialog", { name: "Impor CSV" });
    const csv = "tanggal,jenis,kategori,jumlah,catatan\n2026-12-01,keluar,Kebutuhan rumah tgg,12500000,\n2026-12-02,keluar,Transport,155000,\n2026-12-03,keluar,Makan,9000,\n";
    await d.locator('input[type="file"]').setInputFiles({ name: "kas.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await d.getByRole("button", { name: "Impor 3 catatan" }).click();
    await expect(d.getByText(/Selesai\./)).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/ringkasan");
      const rows = page.getByRole("list", { name: "Rincian pengeluaran per kategori" }).getByRole("listitem");
      await expect(rows).toHaveCount(3);
      await expect(rows.first()).toContainText("Kebutuhan rumah tggRp 12.500.00099%");
      expect(await axe(page)).toEqual([]);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/kat-${width}.png`, fullPage: true });
      const cells = await rows.evaluateAll((els) => els.map((li) => [...li.firstElementChild!.children].map((c) => {
        const r = document.createRange();
        r.selectNodeContents(c);
        const b = c.childNodes.length ? r.getBoundingClientRect() : c.getBoundingClientRect();
        return { left: b.left, right: b.right, height: b.height };
      })));
      for (const col of [2, 3]) expect(new Set(cells.map((c) => Math.round(c[col].right))).size).toBe(1);
      for (const row of cells) {
        for (let i = 1; i < 4; i++) expect(row[i].left).toBeGreaterThanOrEqual(row[i - 1].right);
        expect(row[1].height).toBeLessThanOrEqual(50); // two lines at most
      }
      // Choosing the longest name moves nothing. With 5% wider letters (another machine's font) it still fits.
      const longest = rows.first().getByRole("button");
      const name = longest.locator("span").filter({ hasText: /^Kebutuhan rumah tgg$/ });
      const before = await longest.boundingBox();
      await longest.click();
      expect((await longest.boundingBox())!.height).toBe(before!.height);
      await name.evaluate((e) => (e.style.fontSize = "105%"));
      expect((await name.boundingBox())!.height).toBeLessThanOrEqual(52);
      expect(await axe(page)).toEqual([]);
      await longest.click(); // back to the total
      const ring = (await page.getByRole("img", { name: /Pengeluaran per kategori/ }).boundingBox())!;
      const total = (await page.getByText("Total keluar", { exact: true }).locator("xpath=following-sibling::strong").boundingBox())!;
      expect(total.width).toBeLessThan(ring.width * 0.66);
      expect(Math.abs(total.x + total.width / 2 - (ring.x + ring.width / 2))).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });

  test("Total in the ring: long totals fit in the hole", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    for (const [n, amount, shown] of [[1, "900000000", "Rp 900.000.000"], [2, "900000000", "Rp 1.800.000.000"]] as const) {
      await page.goto("/profil");
      await page.getByRole("button", { name: "Impor CSV" }).click();
      const d = page.getByRole("dialog", { name: "Impor CSV" });
      await d.locator('input[type="file"]').setInputFiles({ name: "kas.csv", mimeType: "text/csv", buffer: Buffer.from(`tanggal,jenis,kategori,jumlah,catatan\n2026-12-0${n},keluar,Makan,${amount},\n`) });
      await d.getByRole("button", { name: "Impor 1 catatan" }).click();
      await expect(d.getByText(/Selesai\./)).toBeVisible();
      await page.goto("/ringkasan");
      const total = page.getByText("Total keluar", { exact: true }).locator("xpath=following-sibling::strong");
      await expect(total).toHaveText(shown);
      const ring = (await page.getByRole("img", { name: /Pengeluaran per kategori/ }).boundingBox())!;
      expect((await total.boundingBox())!.width).toBeLessThan(ring.width * 0.64);
    }
  });
});
