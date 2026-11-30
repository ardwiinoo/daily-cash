import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { at, fixClock, revealLazy, afterVaultSaved, freshUser, keys, makeInvite, newContext, quickAdd, watch } from "./helpers";

// Fase 6b: aksesibilitas otomatis dengan axe (WCAG 2.0/2.1/2.2 A dan AA + praktik baik).
// Gerbang PRD: tanpa pelanggaran serius. Di sini lebih ketat: tanpa pelanggaran APA PUN pada aturan WCAG A/AA
// untuk setiap layar dan keadaan (sheet terbuka, toast, chart, kosong, penuh).

test.setTimeout(180_000);

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function scan(page: Page, name: string) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map((v) => `${v.impact} ${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `axe: ${name}`).toEqual([]);
  // praktik baik (moderat): dicatat, tidak ada yang serius/kritis
  const best = await new AxeBuilder({ page }).withTags(["best-practice"]).analyze();
  const bad = best.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.impact} ${v.id}: ${v.nodes[0]?.target.join(" ")}`), `axe best-practice serius: ${name}`).toEqual([]);
}

test.describe("Aksesibilitas (axe)", () => {
  test("halaman publik: masuk, daftar (semua langkah), tanpa undangan, tidak ditemukan", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" }); // axe membaca kontras saat memudar; tanpa gerak hasilnya pasti
    const problems = watch(page);
    await page.goto("/masuk");
    await expect(page.getByRole("heading", { name: "Masuk" })).toBeVisible();
    await scan(page, "masuk");
    await page.getByRole("button", { name: "Masuk" }).click(); // galat tampil
    await expect(page.locator("p.dc-error")).toBeVisible();
    await scan(page, "masuk dengan galat");

    await page.goto("/daftar");
    await scan(page, "daftar tanpa undangan");

    await page.goto(`/daftar?i=${await makeInvite()}`);
    await scan(page, "daftar langkah 1");
    await page.getByRole("button", { name: "Buat 12 kata saya" }).click();
    await scan(page, "daftar frasa");
    await page.getByLabel("Saya sudah menyimpan 12 kata ini").check();
    await page.getByRole("button", { name: "Lanjut ke uji ulang" }).click();
    await scan(page, "daftar uji ulang");

    await page.goto("/halaman-yang-tidak-ada");
    await expect(page.getByRole("heading", { name: "Halaman tidak ditemukan" })).toBeVisible();
    await scan(page, "404");
    expect(problems.filter((p) => !/404|Failed to load resource/.test(p))).toEqual([]);
    await ctx.close();
  });

  test("aplikasi: Catat, Riwayat, Ringkasan, Profil dengan data, sheet, toast, chart, target", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fixClock(page, at(2026, 12, 15, 12, 0));
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();

    // Catat kosong
    await scan(page, "catat kosong");

    // data untuk chart dan daftar
    await quickAdd(page, { cat: "out-makan", amount: ["5", "0", "000"], note: "makan zeta" });
    await scan(page, "catat dengan toast Urungkan"); // toast sedang tampil
    await quickAdd(page, { cat: "out-transport", amount: ["2", "0", "000"] });
    await quickAdd(page, { cat: "out-belanja", amount: ["1", "0", "000"] });
    await quickAdd(page, { cat: "out-hiburan", amount: ["4", "000"], date: "2026-12-14" });
    await quickAdd(page, { cat: "in-gaji", type: "in", amount: ["1", "000", "000"] });
    await page.getByTestId("type-out").click();
    await expect(page.locator(".dc-toast")).toHaveCount(1);
    await scan(page, "catat dengan daftar hari ini");

    // sheet tambah kategori
    await page.getByTestId("cat-add").click();
    await scan(page, "sheet kategori baru");
    await page.keyboard.press("Escape");

    // sheet ubah catatan dan konfirmasi hapus
    await page.getByTestId("entry-row").first().click();
    await scan(page, "sheet ubah catatan");
    await page.getByTestId("edit-delete").click();
    await scan(page, "sheet konfirmasi hapus");
    await page.keyboard.press("Escape");

    // Riwayat
    await page.getByRole("link", { name: "Riwayat" }).click();
    await expect(page.getByTestId("day-group").first()).toBeVisible();
    await scan(page, "riwayat");
    await page.getByTestId("search").fill("tidak-ada");
    await scan(page, "riwayat tanpa hasil");

    // target lalu Ringkasan dengan semua chart
    await page.goto("/profil");
    await page.getByTestId("target-input").fill("100000");
    await afterVaultSaved(page, () => page.getByTestId("target-save").click());
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.locator('[data-chart="donut"]')).toBeVisible();
    await expect(page.getByTestId("target-card")).toBeVisible();
    for (const slot of ["daily", "paired"]) await page.locator(`[data-lazy-slot="${slot}"]`).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-chart="paired"]')).toBeVisible();
    await scan(page, "ringkasan dengan chart dan target");
    await page.getByTestId("month-prev").click();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-11");
    await scan(page, "ringkasan bulan kosong");

    // Profil dan sub-layar
    await page.getByRole("link", { name: "Profil" }).click();
    await revealLazy(page, "reminder");
    await expect(page.getByTestId("reminder")).toBeVisible();
    await scan(page, "profil");
    await page.getByTestId("verify-open").click();
    await scan(page, "sheet periksa frasa");
    await page.keyboard.press("Escape");
    await revealLazy(page, "data");
    await page.getByTestId("wipe-open").click();
    await scan(page, "sheet zona berbahaya");
    await page.keyboard.press("Escape");
    await page.getByTestId("to-categories").click();
    await expect(page.getByTestId("catrow-out-makan")).toBeVisible();
    await scan(page, "profil kategori");
    await page.getByTestId("more-out-makan").click();
    await scan(page, "menu aksi kategori");
    await page.getByTestId("edit-out-makan").click();
    await scan(page, "sheet ubah kategori");
    await page.keyboard.press("Escape");

    expect(problems).toEqual([]);
  });

  test("galat muat yang ramah: pesan tenang dan tombol Coba lagi (bulan gagal dimuat)", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/entries?**", (route) => route.abort("connectionreset"));
    await page.goto("/riwayat");
    await expect(page.getByTestId("load-error")).toContainText("data Anda aman");
    await scan(page, "riwayat galat muat");
    await page.unroute("**/api/entries?**");
    await page.getByTestId("load-retry").click();
    await expect(page.getByTestId("history-empty")).toBeVisible();
    void keys;
    expect(problems.filter((p) => !/Failed to load resource|net::ERR|Failed to fetch/i.test(p))).toEqual([]);
  });
});
