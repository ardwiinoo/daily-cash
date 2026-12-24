import { expect, test, type Page } from "@playwright/test";
import { axe, db, signUp } from "./helpers";

const NOW = new Date("2026-12-12T03:00:00Z"); // 10:00 on 12 December 2026 in Jakarta
const V2 = [
  "tanggal,jenis,kategori,jumlah,catatan,waktu,sumber,langganan,periode,id",
  "2026-12-01,masuk,Gaji,3141592,,2026-12-01T01:05:12Z,manual,,,id-gaji",
  "2026-12-10,keluar,Makan,15000,bakso-uji,2026-12-10T05:41:03Z,manual,,,id-bakso",
  "2026-12-05,keluar,Hiburan,54000,,2026-12-05T02:10:44Z,langganan,Netflix,2026-12,id-nflx",
  "2026-12-06,keluar,Kopi Uji,12000,pagi,,manual,,,id-kopi",
  "",
].join("\r\n");

const file = (text: string, name = "kas.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text, "utf8") });

async function start(page: Page) {
  await signUp(page);
  await page.clock.setFixedTime(NOW);
  await page.goto("/profil");
  await expect(page.getByRole("heading", { name: "Profil", level: 1 })).toBeVisible();
}

async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Impor CSV" }).click();
  return page.getByRole("dialog", { name: "Impor CSV" });
}

const userIdOf = (page: Page) => page.evaluate(async () => (await (await fetch("/api/auth/session")).json()).user_id as string);
const entryCount = (uid: string) => db(async (c) => Number((await c.query("select count(*) as n from entries where user_id = $1", [uid])).rows[0].n));

test.describe("Import reads v2 and v3 CSV files", () => {
  test("A v2 file shows a preview, imports on confirm, and the rows show in Riwayat; axe passes in each state", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    expect(await axe(page)).toEqual([]);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await expect(d.getByText("4", { exact: true }).first()).toBeVisible();
    await expect(d.getByText("catatan siap diimpor")).toBeVisible();
    await expect(d.getByText("Kategori baru yang dibuat: Kopi Uji.")).toBeVisible();
    await expect(d.getByText(/Tagihan langganan v2 tidak ikut/)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    expect(await entryCount(uid)).toBe(0);
    await d.getByRole("button", { name: "Impor 4 catatan" }).click();
    await expect(d.getByText(/Selesai\. 4 catatan ditambahkan/)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await d.getByRole("button", { name: "Tutup" }).click();
    await expect.poll(() => entryCount(uid)).toBe(4);
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Riwayat" }).click();
    await expect(page.getByRole("button", { name: /bakso-uji.*Keluar.*15\.000/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Gaji.*Masuk.*3\.141\.592/ })).toBeVisible();
  });

  test("A file without the jumlah column is refused with the column named", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file("tanggal,jenis,kategori,catatan\n2026-12-01,keluar,Makan,x\n"));
    await expect(d.getByRole("alert")).toContainText('Kolom "jumlah" tidak ada');
    expect(await entryCount(uid)).toBe(0);
  });
});

test.describe("Each row is validated and invalid rows are reported", () => {
  test("Invalid rows are listed with row numbers and valid rows still import", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file("tanggal,jenis,kategori,jumlah,catatan\n2026-12-01,keluar,Makan,5000,ok\n2026-13-01,keluar,Makan,5000,bad\n2026-12-02,keluar,Makan,15.000,bad\n"));
    await expect(d.getByText("2 baris tidak valid dan dilewati.")).toBeVisible();
    await d.getByText("Lihat baris yang dilewati").click();
    await expect(d.getByText(/Baris 3:/)).toBeVisible();
    await expect(d.getByText(/Baris 4:/)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await d.getByRole("button", { name: "Impor 1 catatan" }).click();
    await expect(d.getByText(/Selesai\. 1 catatan ditambahkan/)).toBeVisible();
  });
});

test.describe("Preview before anything is saved", () => {
  test("Cancel at the preview creates nothing", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await expect(d.getByRole("button", { name: "Impor 4 catatan" })).toBeVisible();
    await d.getByRole("button", { name: "Batal" }).click();
    expect(await entryCount(uid)).toBe(0);
    await page.getByRole("button", { name: "Kelola kategori" }).click();
    await expect(page.getByText("Kopi Uji")).toHaveCount(0);
  });
});

test.describe("Duplicates are not imported twice", () => {
  test("The same file twice adds nothing the second time", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    let d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await d.getByRole("button", { name: "Impor 4 catatan" }).click();
    await expect(d.getByText(/Selesai\. 4 catatan ditambahkan/)).toBeVisible();
    await d.getByRole("button", { name: "Tutup" }).click();
    d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await expect(d.getByText("4 sudah ada, jadi dilewati.")).toBeVisible();
    await expect(d.getByRole("button", { name: "Tidak ada yang diimpor" })).toBeDisabled();
    expect(await entryCount(uid)).toBe(4);
  });
});

test.describe("Imported rows are real records", () => {
  test("Nothing readable from the file is on the server", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await d.getByRole("button", { name: "Impor 4 catatan" }).click();
    await expect(d.getByText(/Selesai\. 4 catatan ditambahkan/)).toBeVisible();
    const dump = await db(async (c) => JSON.stringify((await c.query("select * from entries where user_id = $1", [uid])).rows) + JSON.stringify((await c.query("select * from vault where user_id = $1", [uid])).rows));
    for (const needle of ["3141592", "bakso-uji", "Kopi Uji", "id-bakso"]) expect(dump).not.toContain(needle);
  });

  test("Offline: the sheet says a connection is needed", async ({ page, context }) => {
    await start(page);
    const uid = await userIdOf(page);
    const d = await openSheet(page);
    await expect(d.getByText(/Pilih file CSV/)).toBeVisible();
    await context.setOffline(true);
    await d.locator('input[type="file"]').setInputFiles(file(V2));
    await expect(d.getByRole("alert")).toContainText("Butuh koneksi");
  });
});
