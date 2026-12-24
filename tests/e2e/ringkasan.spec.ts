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
