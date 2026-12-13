import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { at, fixClock, freshUser, quickAdd } from "./helpers";

// Langganan: tagihan berulang di vault terenkripsi; yang jatuh tempo otomatis menjadi pengeluaran bulanan.
test.setTimeout(120_000);

async function addSub(page: Page, o: { nama: string; amount: string; day: number; yearly?: boolean; month?: number; start?: string }) {
  await page.getByTestId("sub-add").click();
  await page.getByTestId("sub-name").fill(o.nama);
  await page.getByTestId("sub-amount").fill(o.amount);
  if (o.yearly) {
    await page.getByTestId("sub-cycle-yearly").click();
    await page.getByTestId("sub-month").selectOption(String(o.month ?? 1));
  }
  await page.getByTestId("sub-day").selectOption(String(o.day));
  if (o.start) await page.getByTestId("sub-start").fill(o.start);
  await page.getByTestId("sub-save").click();
  await expect(page.locator(".dc-toast")).toContainText("ditambahkan");
}

async function showBalance(page: Page) {
  if ((await page.getByTestId("toggle-balance").getAttribute("aria-pressed")) !== "true") await page.getByTestId("toggle-balance").click();
}

test.describe("Langganan", () => {
  test("tagihan jatuh tempo otomatis memotong saldo (bisa minus), yang akan datang terpisah, berhenti menghentikan tagihan baru", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await fixClock(page, at(2026, 12, 13, 12, 0)); // 13 Des 2026
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();
    await quickAdd(page, { type: "in", cat: "in-gaji", amount: ["1", "0", "0", "000"] }); // pemasukan Rp 100.000

    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Langganan" }).click();
    await expect(page.getByTestId("sub-empty")).toBeVisible();
    await addSub(page, { nama: "Netflix", amount: "54000", day: 5 }); // sudah lewat bulan ini: terpotong
    await addSub(page, { nama: "Spotify", amount: "60000", day: 20 }); // belum: akan datang
    await expect(page.getByTestId("sub-paid")).toHaveText("Rp 54.000");
    await expect(page.getByTestId("sub-upcoming")).toHaveText("Rp 60.000");
    await expect(page.getByTestId("sub-month-total")).toHaveText("Rp 114.000");
    await expect(page.getByTestId("sub-monthly-eq")).toContainText("2 langganan aktif · setara Rp 114.000");
    // urut menurut tagihan berikutnya: Spotify (20 Des) lebih dulu dari Netflix (5 Jan)
    await expect(page.getByTestId("sub-row").first()).toContainText("Spotify");
    await expect(page.getByTestId("sub-row").first()).toContainText("7 hari lagi");

    // Catat: saldo = 100.000 - 54.000; setelah tagihan akan datang menjadi minus
    await page.getByRole("link", { name: "Catat", exact: true }).click();
    await showBalance(page);
    await expect(page.getByTestId("balance")).toHaveText("Rp 46.000");
    await expect(page.getByTestId("home-subs")).toContainText("Langganan akan datang Rp 60.000");
    await expect(page.getByTestId("home-subs")).toContainText("-Rp 14.000");

    // Ringkasan memuat pengeluaran langganan; Riwayat menampilkannya tanpa geser-hapus
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByTestId("sum-out")).toHaveText("Rp 54.000");
    await expect(page.getByTestId("sum-subs")).toContainText("Rp 54.000");
    await page.getByRole("link", { name: "Riwayat" }).click();
    const row = page.locator('[data-testid="entry-row"][data-sub="true"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Netflix");
    await expect(row).toContainText("-Rp 54.000");
    await expect(page.getByTestId("swipe-row")).toHaveCount(1); // hanya pemasukan nyata yang bisa digeser

    // berhenti langganan: tagihan yang sudah terpotong tetap, bulan berikutnya tidak ditagih lagi
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Langganan" }).click();
    await page.getByTestId("sub-row").filter({ hasText: "Netflix" }).click();
    await page.getByTestId("sub-end").click();
    await page.getByTestId("sub-end-yes").click();
    await expect(page.getByTestId("sub-row").filter({ hasText: "Berhenti" })).toHaveCount(1);
    await expect(page.getByTestId("sub-paid")).toHaveText("Rp 54.000");
    await fixClock(page, at(2027, 1, 10, 12, 0)); // bulan depan
    await page.reload();
    await expect(page.getByTestId("sub-paid")).toHaveText("Rp 0"); // Netflix berhenti; Spotify baru jatuh tempo 20 Jan
    await expect(page.getByTestId("sub-upcoming")).toHaveText("Rp 60.000");

    // langganan lagi: salinan baru aktif mulai hari ini
    await page.getByTestId("sub-row").filter({ hasText: "Berhenti" }).click();
    await page.getByTestId("sub-resub").click();
    await expect(page.getByTestId("sub-row")).toHaveCount(3); // Spotify, Netflix (baru), Netflix (berhenti)
    expect(problems).toEqual([]);
  });

  test("ubah nominal: riwayat lama tetap, nominal baru berlaku mulai hari ini; tahunan hanya di bulannya", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await fixClock(page, at(2026, 12, 13, 12, 0));
    await page.reload();
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Langganan" }).click();
    await addSub(page, { nama: "Gym", amount: "50000", day: 5, start: "2026-11-01" });
    await addSub(page, { nama: "Domain", amount: "240000", day: 10, yearly: true, month: 3, start: "2026-01-01" });
    await expect(page.getByTestId("sub-paid")).toHaveText("Rp 50.000"); // Domain tahunan: bukan bulan Maret

    await page.getByTestId("sub-row").filter({ hasText: "Gym" }).click();
    await page.getByTestId("sub-edit").click();
    await page.getByTestId("sub-amount").fill("65000");
    await page.getByTestId("sub-save").click();
    await expect(page.locator(".dc-toast")).toContainText("Nominal baru berlaku mulai hari ini");
    await expect(page.getByTestId("sub-paid")).toHaveText("Rp 50.000"); // 5 Des masih nominal lama
    await expect(page.getByTestId("sub-row").filter({ hasText: "Gym" }).filter({ hasText: "Rp 65.000" })).toHaveCount(1); // aktif: nominal baru
    await expect(page.getByTestId("sub-row").filter({ hasText: "Gym" }).filter({ hasText: "Rp 50.000" })).toHaveCount(1); // berhenti: nominal lama

    // Riwayat November juga tetap Rp 50.000
    await page.getByRole("link", { name: "Riwayat" }).click();
    await page.getByTestId("month-prev").click();
    await expect(page.getByTestId("month-total")).toContainText("Keluar Rp 50.000");
    expect(problems).toEqual([]);
  });

  test("aksesibilitas dan tata letak: halaman, sheet form, sheet detail (360 px)", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fixClock(page, at(2026, 12, 13, 12, 0));
    await page.reload();
    await page.goto("/langganan");
    await addSub(page, { nama: "Netflix", amount: "54000", day: 5 });
    await addSub(page, { nama: "Spotify Premium", amount: "60000", day: 20 });
    await addSub(page, { nama: "Domain tahunan", amount: "240000", day: 10, yearly: true, month: 3, start: "2026-01-01" });
    const shots = process.env.SHOTS;
    if (shots) {
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: 360, height: h });
      await page.screenshot({ path: `${shots}/langganan-360.png` });
      await page.setViewportSize({ width: 360, height: 780 });
    }
    const scan = async (name: string) => {
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`), `axe: ${name}`).toEqual([]);
    };
    await scan("langganan");
    const o = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    expect(o.s).toBeLessThanOrEqual(o.c);
    await page.getByTestId("sub-add").click();
    await scan("form langganan");
    await page.keyboard.press("Escape");
    await page.getByTestId("sub-row").first().click();
    await scan("detail langganan");
    expect(problems).toEqual([]);
  });
});
