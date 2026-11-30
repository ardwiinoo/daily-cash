import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { afterVaultSaved, countEntries, dbQuery, freshUser, loginWithPhrase, pastePhrase, userIdOf } from "./helpers";

// Fase 3: alur 8.2 (Catat), 8.3 (kategori), 8.4 (Riwayat), 8.7 (Profil), 8.8 (antrean offline).
// Hanya data sintetis. Tidak boleh ada kesalahan konsol maupun dialog bawaan peramban.

test.setTimeout(120_000);

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function keys(page: Page, seq: string[]) {
  for (const k of seq) await page.getByTestId(`key-${k}`).click();
}

type Quick = { cat: string; amount: string[]; note?: string; type?: "in" | "out"; date?: string };
async function quickAdd(page: Page, q: Quick) {
  if (q.type === "in") await page.getByTestId("type-in").click();
  else await page.getByTestId("type-out").click();
  await keys(page, q.amount);
  await page.getByTestId(`cat-${q.cat}`).click();
  if (q.note) await page.getByTestId("note").fill(q.note);
  if (q.date) await page.getByTestId("date-input").fill(q.date);
  await page.getByTestId("save").click();
  await expect(page.locator(".dc-toast")).toContainText("Tersimpan");
  await expect(page.getByTestId("amount")).toHaveText("Rp 0");
}

const toastAction = (page: Page) => page.locator(".dc-toast-action");

test.describe("Catat (PRD 8.2)", () => {
  test("sapaan menurut jam perangkat dan nama dari vault", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    for (const [h, part] of [[5, "pagi"], [12, "siang"], [16, "sore"], [20, "malam"], [2, "malam"], [4, "pagi"], [10, "pagi"], [11, "siang"], [18, "malam"]] as const) {
      await page.clock.setFixedTime(new Date(2026, 11, 1, h, 0, 0));
      await page.reload();
      await expect(page.getByTestId("greeting")).toHaveText(`Selamat ${part}`);
    }
    await page.goto("/profil");
    await page.getByTestId("name-input").fill("Viona");
    await afterVaultSaved(page, () => page.getByTestId("name-save").click());
    await page.goto("/");
    await expect(page.getByTestId("greeting")).toHaveText("Selamat malam, Viona"); // jam tetap terakhir 18:00
    expect(problems).toEqual([]);
  });

  test("numpad, simpan, Urungkan, ingat kategori, ubah, hapus dengan Urungkan, saldo", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);

    // saldo tersembunyi bawaan; pilihan diingat
    await expect(page.getByTestId("balance")).toHaveText("Rp •••••");
    await afterVaultSaved(page, () => page.getByTestId("toggle-balance").click());
    await expect(page.getByTestId("balance")).toHaveText("Rp 0");

    // numpad
    await expect(page.getByTestId("amount")).toHaveText("Rp 0");
    await keys(page, ["1", "5", "000"]);
    await expect(page.getByTestId("amount")).toHaveText("Rp 15.000");
    await keys(page, ["back"]);
    await expect(page.getByTestId("amount")).toHaveText("Rp 1.500");
    await keys(page, ["0"]);
    await expect(page.getByTestId("amount")).toHaveText("Rp 15.000");

    // validasi
    await page.getByTestId("save").click();
    await page.getByTestId("note").fill("sarapan zeta");
    await page.getByTestId("cat-out-makan").click();

    // simpan, lalu Urungkan
    await page.getByTestId("save").click();
    await expect(page.locator(".dc-toast")).toContainText("Tersimpan: Rp 15.000");
    await expect(page.getByTestId("amount")).toHaveText("Rp 0"); // numpad kembali ke 0
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await toastAction(page).click();
    await expect(page.getByTestId("today-empty")).toBeVisible();
    await expect.poll(() => countEntries(uid)).toBe(0);

    // simpan lagi (kali ini dipertahankan); kategori terakhir diingat
    await keys(page, ["2", "5", "000"]);
    await page.getByTestId("save").click();
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("cat-out-makan")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => countEntries(uid)).toBe(1);
    await expect(page.getByTestId("balance")).toHaveText("-Rp 25.000");

    // ubah
    await page.getByTestId("entry-row").first().click();
    await page.getByTestId("edit-amount").fill("20000");
    await page.getByTestId("edit-note").fill("makan siang zeta");
    await page.getByTestId("edit-save").click();
    await expect(page.getByTestId("entry-row").first()).toContainText("Rp 20.000");
    await expect(page.getByTestId("entry-row").first()).toContainText("makan siang zeta");

    // hapus lewat sheet (bukan window.confirm) lalu Urungkan
    await page.getByTestId("entry-row").first().click();
    await page.getByTestId("edit-delete").click();
    await expect(page.getByTestId("delete-confirm")).toBeVisible();
    await page.getByTestId("delete-confirm-yes").click();
    await expect(page.getByTestId("today-empty")).toBeVisible();
    await toastAction(page).click();
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("entry-row").first()).toContainText("Rp 20.000");

    // ... dan hapus lagi sampai tuntas
    await page.getByTestId("entry-row").first().click();
    await page.getByTestId("edit-delete").click();
    await page.getByTestId("delete-confirm-yes").click();
    await expect(page.getByTestId("today-empty")).toBeVisible();
    await expect.poll(() => countEntries(uid)).toBe(0);

    // pilihan saldo bertahan setelah muat ulang (tersimpan terenkripsi di vault)
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();
    await expect(page.getByTestId("balance")).toHaveText("Rp 0");
    expect(problems).toEqual([]);
  });

  test("chip tanggal: kemarin tersimpan di tanggal itu; masa depan ditolak; jenis diingat", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);
    const now = new Date();
    const yesterday = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

    await keys(page, ["7", "000"]);
    await page.getByTestId("date-yesterday").click();
    await page.getByTestId("save").click();
    await expect(page.locator(".dc-toast")).toContainText("Tersimpan");
    await expect.poll(async () => (await dbQuery<{ d: string }>("SELECT occurred_on::text d FROM entries WHERE user_id=$1", [uid])).map((r) => r.d)).toEqual([yesterday]);
    await expect(page.getByTestId("date-today")).toHaveAttribute("aria-pressed", "true"); // tanggal kembali ke hari ini

    await keys(page, ["3", "000"]);
    await page.getByTestId("date-input").fill("2099-01-01");
    await page.getByTestId("save").click();
    await expect(page.getByTestId("catat-error")).toContainText("masa depan");
    await expect.poll(() => countEntries(uid)).toBe(1);

    // jenis terakhir diingat setelah muat ulang
    await page.getByTestId("type-in").click();
    await expect(page.getByTestId("cat-in-gaji")).toBeVisible();
    await page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT");
    await page.reload();
    await expect(page.getByTestId("type-in")).toHaveAttribute("aria-pressed", "true");
    expect(problems).toEqual([]);
  });

  test("kategori baru lewat '+': validasi nama, warna, ikon, tersimpan di vault dan terlihat di perangkat lain", async ({ browser }) => {
    const u = await freshUser(browser);
    const { page, problems } = u;
    await page.getByTestId("cat-add").click();
    await page.getByTestId("cat-name").fill("Kopi  susu");
    await page.getByTestId("cat-save").click();
    await expect(page.locator("p.dc-error")).toContainText("spasi ganda");
    await page.getByTestId("cat-name").fill("makan");
    await page.getByTestId("cat-save").click();
    await expect(page.locator("p.dc-error")).toContainText("Sudah ada");
    await page.getByTestId("cat-name").fill("x".repeat(21));
    await page.getByTestId("cat-save").click();
    await expect(page.locator("p.dc-error")).toContainText("20");
    await page.getByTestId("cat-name").fill("KopiZeta");
    await page.getByRole("button", { name: "Mentega" }).click();
    await page.getByRole("button", { name: "Ikon ☕" }).click();
    await afterVaultSaved(page, () => page.getByTestId("cat-save").click());
    const chip = page.locator('[data-testid^="cat-c-"]').first();
    await expect(chip).toContainText("KopiZeta");
    await expect(chip).toHaveAttribute("aria-pressed", "true"); // langsung terpilih

    // transaksi dengan kategori baru
    await keys(page, ["9", "000"]);
    await page.getByTestId("save").click();
    await expect(page.getByTestId("entry-row").first()).toContainText("KopiZeta");

    // perangkat lain (konteks bersih) melihat kategori dan transaksi yang sama
    await expect.poll(async () => countEntries(await userIdOf(page))).toBe(1);
    const other = await loginWithPhrase(browser, u.phrase);
    await expect(other.page.locator('[data-testid^="cat-c-"]').first()).toContainText("KopiZeta");
    await expect(other.page.getByTestId("entry-row").first()).toContainText("KopiZeta");
    expect(other.problems).toEqual([]);
    expect(problems).toEqual([]);
  });
});

test.describe("Riwayat (PRD 8.4)", () => {
  test("bulan awal = bulan berjalan, per hari dengan total, cari, filter, bulan lalu, ubah, geser hapus dengan Urungkan", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);
    await page.clock.setFixedTime(new Date(2026, 11, 15, 12, 0, 0)); // 15 Des 2026
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();

    await quickAdd(page, { cat: "out-makan", amount: ["2", "5", "000"], note: "nasi zeta" });
    await quickAdd(page, { cat: "in-gaji", type: "in", amount: ["3", "000", "000"], note: "gaji bulanan" });
    await page.getByTestId("type-out").click();
    await quickAdd(page, { cat: "out-transport", amount: ["5", "000"], date: "2026-12-14" });
    await quickAdd(page, { cat: "out-belanja", amount: ["7", "000"], note: "bulan lalu", date: "2026-11-15" });
    await expect.poll(() => countEntries(uid)).toBe(4);

    await page.goto("/riwayat");
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-12"); // bulan berjalan
    await expect(page.getByTestId("month-label")).toContainText("Desember 2026");
    await expect(page.getByTestId("month-next")).toBeDisabled();
    const groups = page.getByTestId("day-group");
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toHaveAttribute("data-date", "2026-12-15");
    await expect(groups.nth(0)).toContainText("Hari ini");
    await expect(groups.nth(0).getByTestId("day-total")).toContainText("+Rp 3.000.000");
    await expect(groups.nth(0).getByTestId("day-total")).toContainText("-Rp 25.000");
    await expect(groups.nth(1)).toHaveAttribute("data-date", "2026-12-14");
    await expect(groups.nth(1)).toContainText("Kemarin");

    // cari dan filter di perangkat
    await page.getByTestId("search").fill("ZETA");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await page.getByTestId("search").fill("25.000");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await page.getByTestId("search").fill("tidak-ada-ini");
    await expect(page.getByTestId("history-empty")).toContainText("cocok");
    await page.getByTestId("search").fill("");
    await page.getByTestId("filter-in").click();
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("entry-row")).toContainText("Gaji");
    await page.getByTestId("filter-all").click();
    await page.getByTestId("filter-cat").selectOption("out-transport");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await page.getByTestId("filter-cat").selectOption("all");
    await expect(page.getByTestId("entry-row")).toHaveCount(3);

    // bulan lalu
    await page.getByTestId("month-prev").click();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-11");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("entry-row")).toContainText("bulan lalu");
    await page.getByTestId("month-next").click();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-12");

    // ubah dari Riwayat
    await page.getByTestId("entry-row").filter({ hasText: "nasi zeta" }).click();
    await page.getByTestId("edit-amount").fill("30000");
    await page.getByTestId("edit-save").click();
    await expect(page.getByTestId("entry-row").filter({ hasText: "nasi zeta" })).toContainText("Rp 30.000");

    // geser untuk hapus, lalu Urungkan (tunggu sheet benar-benar tertutup agar tidak menghalangi penunjuk)
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    const row = page.getByTestId("swipe-row").filter({ hasText: "nasi zeta" });
    const box = (await row.boundingBox())!;
    await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 220, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator(".dc-toast")).toContainText("Dihapus");
    await expect(page.getByTestId("entry-row").filter({ hasText: "nasi zeta" })).toHaveCount(0);
    await toastAction(page).click();
    await expect(page.getByTestId("entry-row").filter({ hasText: "nasi zeta" })).toHaveCount(1);
    await expect.poll(() => countEntries(uid)).toBe(4);

    // geser tidak cukup jauh = tidak menghapus; ketuk membuka sheet
    const row2 = page.getByTestId("swipe-row").filter({ hasText: "gaji bulanan" });
    const b2 = (await row2.boundingBox())!;
    await page.mouse.move(b2.x + b2.width - 30, b2.y + b2.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width - 60, b2.y + b2.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId("entry-row").filter({ hasText: "gaji bulanan" })).toHaveCount(1);

    // gerbang: bulan awal selalu bulan berjalan, juga di bulan lain
    await page.clock.setFixedTime(new Date(2027, 2, 10, 9, 0, 0));
    await page.reload();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2027-03");
    expect(problems).toEqual([]);
  });
});

test.describe("Profil (PRD 8.7)", () => {
  test("kategori: urutan, ubah, arsip (data lama tetap), hapus yang tak dipakai, Lainnya terlindungi", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await quickAdd(page, { cat: "out-hiburan", amount: ["4", "000"], note: "nonton zeta" });
    await quickAdd(page, { cat: "out-makan", amount: ["1", "000"] });

    await page.goto("/profil/kategori");
    await expect(page.getByTestId("catrow-out-lainnya")).toBeVisible();
    await expect(page.getByTestId("archive-out-lainnya")).toHaveCount(0);
    await expect(page.getByTestId("delete-out-lainnya")).toHaveCount(0);
    await expect(page.getByTestId("delete-in-lainnya")).toHaveCount(0);

    // urutan: turunkan Makan di bawah Transport
    const firstOut = () => page.locator('[data-testid^="catrow-out-"]').first();
    await expect(firstOut()).toContainText("Makan");
    await afterVaultSaved(page, () => page.getByRole("button", { name: "Turunkan Makan" }).click());
    await expect(firstOut()).toContainText("Transport");

    // ubah nama
    await page.getByTestId("edit-out-makan").click();
    await page.getByTestId("cat-name").fill("Makan siang");
    await page.getByRole("button", { name: "Lavender" }).click();
    await afterVaultSaved(page, () => page.getByTestId("cat-save").click());
    await expect(page.getByTestId("catrow-out-makan")).toContainText("Makan siang");

    // arsip kategori yang dipakai: catatan lama tetap menampilkan nama
    await afterVaultSaved(page, () => page.getByTestId("archive-out-hiburan").click());
    await expect(page.getByTestId("catrow-out-hiburan")).toContainText("(arsip)");

    // hapus kategori yang dipakai = diarsipkan
    await page.getByTestId("delete-out-makan").click();
    await page.getByTestId("cat-delete-yes").click();
    await expect(page.locator(".dc-toast")).toContainText("diarsipkan");
    await expect(page.getByTestId("catrow-out-makan")).toContainText("(arsip)");

    // hapus kategori yang belum dipakai = benar-benar dihapus
    await page.getByTestId("delete-out-tagihan").click();
    await page.getByTestId("cat-delete-yes").click();
    await expect(page.locator(".dc-toast")).toContainText("dihapus");
    await expect(page.getByTestId("catrow-out-tagihan")).toHaveCount(0);

    // di Catat: kategori arsip tidak muncul; di Riwayat: tetap bernama
    await page.goto("/");
    await expect(page.getByTestId("cat-out-hiburan")).toHaveCount(0);
    await expect(page.getByTestId("cat-out-makan")).toHaveCount(0);
    await expect(page.getByTestId("cat-out-tagihan")).toHaveCount(0);
    await expect(page.getByTestId("entry-row").filter({ hasText: "nonton zeta" })).toContainText("Hiburan");
    await expect(page.getByTestId("entry-row").filter({ hasText: "Makan siang" })).toHaveCount(1);
    expect(problems).toEqual([]);
  });

  test("periksa frasa, ekspor CSV di perangkat, tentang", async ({ browser }) => {
    const u = await freshUser(browser);
    const { page, problems } = u;
    await quickAdd(page, { cat: "out-makan", amount: ["1", "5", "000"], note: 'bakso, "enak" zeta' });
    await quickAdd(page, { cat: "in-gaji", type: "in", amount: ["2", "000", "000"], note: "=1+1" });
    await expect.poll(async () => countEntries(await userIdOf(page))).toBe(2);

    await page.goto("/profil");
    await expect(page.getByTestId("about")).toContainText("Lupa 12 kata berarti data hilang");
    await expect(page.getByTestId("about")).toContainText("mempercayai pemilik server");

    await page.getByTestId("verify-open").click();
    await pastePhrase(page, "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".split(" "));
    await page.getByTestId("verify-submit").click();
    await expect(page.getByTestId("verify-bad")).toBeVisible();
    await pastePhrase(page, u.phrase);
    await page.getByTestId("verify-submit").click();
    await expect(page.getByTestId("verify-ok")).toBeVisible();
    await page.keyboard.press("Escape");

    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
    expect(dl.suggestedFilename()).toMatch(/^kas-harian-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync(await dl.path(), "utf8");
    expect(csv.startsWith("﻿Tanggal,Waktu,Tipe,Kategori,Jumlah (Rp),Catatan")).toBe(true);
    expect(csv).toContain("Pengeluaran,Makan,15000,\"bakso, \"\"enak\"\" zeta\"");
    expect(csv).toContain("Pemasukan,Gaji,2000000,'=1+1"); // rumus dinetralkan
    expect(problems).toEqual([]);
  });

  test("zona berbahaya: ketik HAPUS; hapus semua data; hapus akun", async ({ browser }) => {
    const u = await freshUser(browser);
    const { page, problems } = u;
    const uid = await userIdOf(page);
    await quickAdd(page, { cat: "out-makan", amount: ["9", "000"], note: "hapus zeta" });
    await page.getByTestId("cat-add").click();
    await page.getByTestId("cat-name").fill("Sementara");
    await afterVaultSaved(page, () => page.getByTestId("cat-save").click());
    await expect.poll(() => countEntries(uid)).toBe(1);

    await page.goto("/profil");
    await page.getByTestId("wipe-open").click();
    await expect(page.getByTestId("danger-confirm")).toBeDisabled();
    await page.getByTestId("danger-input").fill("hapus");
    await expect(page.getByTestId("danger-confirm")).toBeDisabled(); // harus huruf besar persis
    await page.getByTestId("danger-input").fill("HAPUS");
    await expect(page.getByTestId("danger-confirm")).toBeEnabled();
    await page.getByTestId("danger-confirm").click();
    await expect(page.locator(".dc-toast")).toContainText("Semua data dihapus");
    expect(await countEntries(uid)).toBe(0);
    expect(Number((await dbQuery("SELECT count(*)::int n FROM vault WHERE user_id=$1", [uid]))[0].n)).toBe(0);
    expect(Number((await dbQuery("SELECT count(*)::int n FROM users WHERE id=$1", [uid]))[0].n)).toBe(1); // akun tetap
    await page.goto("/");
    await expect(page.getByTestId("today-empty")).toBeVisible();
    await expect(page.getByTestId("cat-out-makan")).toBeVisible(); // pengaturan kembali ke bawaan

    await page.goto("/profil");
    await page.getByTestId("account-open").click();
    await page.getByTestId("danger-input").fill("HAPUS");
    await page.getByTestId("danger-confirm").click();
    await expect(page).toHaveURL(/\/masuk$/);
    expect(Number((await dbQuery("SELECT count(*)::int n FROM users WHERE id=$1", [uid]))[0].n)).toBe(0);
    // frasa lama tidak lagi bisa masuk
    await pastePhrase(page, u.phrase);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator("p.dc-error")).toHaveText("Frasa tidak cocok");
    expect(problems.filter((p) => !p.includes("401"))).toEqual([]);
  });
});

test.describe("Antrean offline (PRD 8.8)", () => {
  test("catat saat offline, tampil 'menunggu sinkron', terkirim sekali saat daring; tidak menggandakan", async ({ browser }) => {
    const { ctx, page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);
    await expect(page.getByTestId("balance")).toBeVisible();

    await ctx.setOffline(true);
    await keys(page, ["1", "2", "3", "4", "5"]);
    await page.getByTestId("cat-out-makan").click();
    await page.getByTestId("note").fill("offline zeta");
    await page.getByTestId("save").click();
    await expect(page.locator(".dc-toast")).toContainText("Tersimpan: Rp 12.345");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("entry-row")).toContainText("menunggu sinkron");
    await expect(page.getByTestId("sync-banner")).toContainText("Offline");
    expect(await countEntries(uid)).toBe(0);

    // tambah satu lagi lalu hapus yang pertama, semuanya masih offline
    await keys(page, ["6", "000"]);
    await page.getByTestId("save").click();
    await expect(page.getByTestId("entry-row")).toHaveCount(2);

    await ctx.setOffline(false);
    await expect(page.getByTestId("sync-banner")).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => countEntries(uid), { timeout: 30_000 }).toBe(2);
    await expect(page.getByTestId("entry-row").filter({ hasText: "menunggu sinkron" })).toHaveCount(0);

    // muat ulang: tetap tepat 2 (tidak ada duplikat)
    await page.reload();
    await expect(page.getByTestId("entry-row")).toHaveCount(2);
    expect(await countEntries(uid)).toBe(2);

    // hapus saat offline: terkirim sebagai DELETE saat daring
    await ctx.setOffline(true);
    await page.getByTestId("entry-row").filter({ hasText: "offline zeta" }).click();
    await page.getByTestId("edit-delete").click();
    await page.getByTestId("delete-confirm-yes").click();
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    expect(await countEntries(uid)).toBe(2);
    await ctx.setOffline(false);
    await expect.poll(() => countEntries(uid), { timeout: 30_000 }).toBe(1);
    expect(problems.filter((p) => !/Failed to load resource|net::ERR|Failed to fetch/i.test(p))).toEqual([]);
  });

  test("respons hilang di jalan: klien mengirim ulang, server tetap hanya satu baris (idempoten)", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);
    let dropped = 0;
    await page.route("**/api/entries/*", async (route) => {
      if (route.request().method() === "PUT" && dropped < 2) {
        dropped++;
        await route.fetch(); // server MENERIMA permintaan...
        await route.abort("connectionreset"); // ...tetapi klien tidak pernah menerima responsnya
        return;
      }
      await route.continue();
    });
    await keys(page, ["8", "000"]);
    await page.getByTestId("cat-out-makan").click();
    await page.getByTestId("save").click();
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await page.evaluate(() => window.dispatchEvent(new Event("online"))); // picu pengiriman ulang
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => countEntries(uid), { timeout: 30_000 }).toBe(1);
    await expect(page.getByTestId("sync-banner")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(500);
    expect(await countEntries(uid)).toBe(1);
    expect(dropped).toBeGreaterThanOrEqual(1);
    expect(problems.filter((p) => !/Failed to load resource|net::ERR|Failed to fetch/i.test(p))).toEqual([]);
  });

  test("keluar saat masih ada catatan tertunda memberi peringatan (catatan tertunda tidak hilang diam-diam)", async ({ browser }) => {
    const a = await freshUser(browser);
    // server menolak jaringan untuk PUT: catatan tertahan di antrean walau perangkat daring
    await a.page.route("**/api/entries/*", (route) => (route.request().method() === "PUT" ? route.abort("connectionreset") : route.continue()));
    await keys(a.page, ["5", "000"]);
    await a.page.getByTestId("cat-out-makan").click();
    await a.page.getByTestId("save").click();
    await expect(a.page.getByTestId("entry-row")).toContainText("menunggu sinkron");
    await a.page.getByRole("link", { name: "Profil" }).click();
    await a.page.getByRole("button", { name: "Keluar dari perangkat ini" }).click();
    await expect(a.page.getByTestId("logout-pending-warning")).toContainText("1 catatan belum tersinkron");
  });
});

test.describe("Properti: server tidak melihat isi", () => {
  test("setelah alur lengkap, kata dan nama yang dimasukkan tidak ada di basis data", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    const uid = await userIdOf(page);
    await page.goto("/profil");
    await page.getByTestId("name-input").fill("VionaQ");
    await afterVaultSaved(page, () => page.getByTestId("name-save").click());
    await page.goto("/");
    await page.getByTestId("cat-add").click();
    await page.getByTestId("cat-name").fill("KategoriQ");
    await afterVaultSaved(page, () => page.getByTestId("cat-save").click());
    await keys(page, ["7", "3", "2", "1", "9", "8", "7"]);
    await page.getByTestId("note").fill("CatatanRahasiaQ");
    await page.getByTestId("save").click();
    await expect.poll(() => countEntries(uid)).toBe(1);

    const needles = ["VionaQ", "KategoriQ", "CatatanRahasiaQ", "7321987", "viona", "rahasiaq"];
    const tables = (await dbQuery<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE '\\_prisma%'")).map((r) => r.tablename);
    let all = "";
    for (const t of tables) for (const r of await dbQuery<{ txt: string }>(`SELECT x::text AS txt FROM "${t}" x`)) all += `${r.txt}\n`;
    for (const r of await dbQuery<{ b: Buffer }>("SELECT ciphertext AS b FROM entries UNION ALL SELECT blob FROM vault")) all += `${Buffer.from(r.b).toString("latin1")}\n${Buffer.from(r.b).toString("hex")}\n`;
    expect(all.length).toBeGreaterThan(500);
    for (const n of needles) expect(all.toLowerCase(), `ditemukan "${n}" di basis data`).not.toContain(n.toLowerCase());
    expect(problems).toEqual([]);
  });
});
