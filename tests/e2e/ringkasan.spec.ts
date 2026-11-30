import { expect, test, type Page } from "@playwright/test";
import { at, afterVaultSaved, freshUser, quickAdd } from "./helpers";

// Fase 4: Ringkasan, chart SVG, target bulanan dan peringatan (PRD 8.5, 8.6).
// Hanya data sintetis. Jam dipalsukan (setFixedTime) agar hari/bulan tetap dan hitungan bisa dipastikan.

test.setTimeout(120_000);

async function setTarget(page: Page, value: string, perCat: Record<string, string> = {}) {
  await page.goto("/profil");
  await page.getByTestId("target-input").fill(value);
  if (Object.keys(perCat).length) {
    await page.getByText("Target per kategori (opsional)").click();
    for (const [id, v] of Object.entries(perCat)) await page.getByTestId(`cat-target-input-${id}`).fill(v);
  }
  await afterVaultSaved(page, () => page.getByTestId("target-save").click());
  await expect(page.locator(".dc-toast")).toContainText(value ? "Target disimpan" : "Target dihapus");
}

test.describe("Ringkasan dan chart (PRD 8.5)", () => {
  test("bulan kosong: keadaan kosong yang ramah dengan satu ajakan; tanpa kalimat 'paling boros'", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByRole("heading", { name: "Ringkasan" })).toBeVisible();
    await expect(page.getByTestId("empty-state").first()).toContainText("Belum ada pengeluaran bulan ini");
    await expect(page.getByTestId("empty-state").first().getByRole("link", { name: "Catat pengeluaran" })).toBeVisible();
    await expect(page.getByTestId("paling-boros")).toHaveCount(0); // tidak ada angka palsu yang tertulis tetap
    await expect(page.locator("[data-chart]")).toHaveCount(0);
    await expect(page.getByTestId("target-empty")).toBeVisible();
    await expect(page.getByTestId("target-set-link")).toHaveAttribute("href", "/profil#target");
    await expect(page.getByTestId("sum-out")).toHaveText("Rp •••••");
    expect(problems).toEqual([]);
  });

  test("donat, batang harian, 6 bulan: angka nyata, padanan teks, garis tepi, tautan ke Riwayat", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.clock.setFixedTime(at(2026, 12, 15, 12, 0)); // 15 Des 2026
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();

    await quickAdd(page, { cat: "out-makan", amount: ["5", "0", "000"], note: "makan zeta" });
    await quickAdd(page, { cat: "out-transport", amount: ["2", "0", "000"] });
    await quickAdd(page, { cat: "out-belanja", amount: ["1", "0", "000"] });
    await quickAdd(page, { cat: "out-lainnya", amount: ["8", "000"] });
    await quickAdd(page, { cat: "out-tagihan", amount: ["5", "000"] });
    await quickAdd(page, { cat: "out-hiburan", amount: ["4", "000"] });
    await quickAdd(page, { cat: "out-kesehatan", amount: ["3", "000"] });
    await quickAdd(page, { cat: "in-gaji", type: "in", amount: ["1", "000", "000"] });
    await quickAdd(page, { cat: "out-makan", amount: ["1", "000"], date: "2026-11-20", type: "out" });

    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-12");

    // kartu: pemasukan, pengeluaran, saldo (disembunyikan bawaan, ada saklar)
    await expect(page.getByTestId("sum-saldo")).toHaveText("Rp •••••");
    await page.getByTestId("toggle-balance").click();
    await expect(page.getByTestId("sum-in")).toHaveText("Rp 1.000.000");
    await expect(page.getByTestId("sum-out")).toHaveText("Rp 100.000");
    await expect(page.getByTestId("sum-saldo")).toHaveText("Rp 900.000");

    // "paling boros" dari data nyata
    await expect(page.getByTestId("paling-boros")).toHaveText("Paling boros bulan ini: Makan — Rp 50.000 (50% dari pengeluaran)");

    // donat: 5 teratas + gabungan; persen jumlahnya 100
    const legend = page.getByTestId("donut-legend").locator("li");
    await expect(legend).toHaveCount(6);
    await expect(legend.nth(0)).toHaveText(/Makan\s*Rp 50\.000\s*50%/);
    await expect(legend.nth(1)).toHaveText(/Transport\s*Rp 20\.000\s*20%/);
    await expect(legend.nth(2)).toHaveText(/Belanja\s*Rp 10\.000\s*10%/);
    await expect(legend.nth(3)).toHaveText(/Lainnya\s*Rp 8\.000\s*8%/);
    await expect(legend.nth(4)).toHaveText(/Tagihan\s*Rp 5\.000\s*5%/);
    await expect(legend.nth(5)).toHaveText(/Kategori lain\s*Rp 7\.000\s*7%/);
    const pcts = (await legend.locator(".dc-legend-num:last-child").allTextContents()).map((t) => parseInt(t, 10));
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);

    // padanan teks dan garis tepi (tidak mengandalkan warna saja)
    const donut = page.locator('[data-chart="donut"] svg');
    await expect(donut).toHaveAttribute("role", "img");
    await expect(donut).toHaveAttribute("aria-label", /Makan 50 persen.*Transport 20 persen/);
    const paths = donut.locator("path");
    await expect(paths).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      const css = await paths.nth(i).evaluate((el) => {
        const s = getComputedStyle(el);
        return { w: s.strokeWidth, stroke: s.stroke, fill: s.fill };
      });
      expect(css.w).toBe("1.5px");
      expect(css.stroke).not.toBe("none");
      expect(css.stroke).not.toBe(css.fill); // garis tepi lebih gelap daripada isi pastel
    }

    // chart di bawah layar dimuat saat mendekati area tampil: gulir ke sana dulu
    await page.locator('[data-lazy-slot="daily"]').scrollIntoViewIfNeeded();
    // batang harian: rata-rata = total / hari berjalan (100.000 / 15), padanan tabel untuk pembaca layar
    const daily = page.locator('[data-chart="daily"]');
    await expect(daily.locator("svg")).toHaveAttribute("aria-label", /total Rp 100\.000.*Rata-rata Rp 6\.667 per hari/);
    await expect(page.getByTestId("daily-summary")).toContainText("Rata-rata harian Rp 6.667");
    await expect(daily.locator("rect")).toHaveCount(1); // semua pengeluaran jatuh pada tanggal 15
    await expect(daily.locator("table tbody tr")).toHaveCount(1);
    await expect(daily.locator("table tbody tr")).toContainText("2026-12-15");
    await expect(daily.locator("rect").first()).toHaveCSS("stroke-width", "1.5px");
    await expect(daily.locator('[data-line="allow"]')).toHaveCount(0); // tanpa target tidak ada garis jatah

    await page.locator('[data-lazy-slot="paired"]').scrollIntoViewIfNeeded();
    // 6 bulan: November punya pengeluaran 1.000, Desember 100.000 / 1.000.000
    const paired = page.locator('[data-chart="paired"]');
    await expect(paired.locator("table tbody tr")).toHaveCount(6);
    await expect(paired.locator("table tbody tr").nth(5)).toHaveText(/Desember 2026\s*Rp 1\.000\.000\s*Rp 100\.000/);
    await expect(paired.locator("table tbody tr").nth(4)).toHaveText(/November 2026\s*Rp 0\s*Rp 1\.000/);
    await expect(paired.locator("g[data-month='2026-12'] rect")).toHaveCount(2);
    await expect(paired.locator("g[data-month='2026-07'] rect")).toHaveCount(0);

    // ketuk irisan pada donat = Riwayat terfilter (juga lewat daftar di bawah)
    await donut.locator("[data-testid=arc-out-makan]").dispatchEvent("click"); // pusat kotak irisan cincin ada di lubang donat
    await expect(page).toHaveURL(/riwayat\?bulan=2026-12&tipe=out&kategori=out-makan/);
    await page.goto("/ringkasan"); // (bukan goBack: pemulihan riwayat peramban melewati jam palsu dan meminta bulan 1970)
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-12");
    await page.getByTestId("slice-out-makan").click();
    await expect(page).toHaveURL(/riwayat\?bulan=2026-12&tipe=out&kategori=out-makan/);
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-12");
    await expect(page.getByTestId("filter-cat")).toHaveValue("out-makan");
    await expect(page.getByTestId("entry-row")).toHaveCount(1);
    await expect(page.getByTestId("entry-row")).toContainText("makan zeta");

    // bulan lalu: hanya satu entri; ringkasan bulan lain
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await page.getByTestId("month-prev").click();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2026-11");
    await expect(page.getByTestId("sum-out")).toHaveText("Rp 1.000");
    await expect(page.getByTestId("donut-legend").locator("li")).toHaveCount(1);
    await expect(page.getByTestId("donut-legend").locator("li").first()).toHaveText(/Makan\s*Rp 1\.000\s*100%/); // satu kategori = 100%
    await expect(page.getByTestId("paling-boros")).toContainText("(100% dari pengeluaran)");
    await page.locator('[data-lazy-slot="daily"]').scrollIntoViewIfNeeded();
    await expect(page.getByTestId("daily-summary")).toContainText("Rata-rata harian Rp 33"); // 1.000 / 30
    expect(problems).toEqual([]);
  });
});

test.describe("Target bulanan dan peringatan (PRD 8.6)", () => {
  test("kartu target, jatah harian, perkiraan; peringatan 80% dan 100% sekali per bulan; bertahan setelah muat ulang", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.clock.setFixedTime(at(2026, 12, 10, 12, 0)); // 10 Des 2026: sisa 22 hari
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();
    await setTarget(page, "100000");
    await page.goto("/");
    await expect(page.getByTestId("home-target")).toContainText("Target: Rp 0 dari Rp 100.000");

    // 70%: belum 80%; tetapi perkiraan akhir bulan (217.000) melampaui target: satu catatan lembut
    await quickAdd(page, { cat: "out-makan", amount: ["7", "0", "000"] });
    await expect(page.locator(".dc-toast")).toContainText("Dengan laju sekarang");
    await expect(page.locator(".dc-toast")).not.toContainText("Hampir sampai");
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByTestId("target-used")).toHaveText("Rp 70.000 dari Rp 100.000");
    await expect(page.getByTestId("target-pct")).toHaveText("70% terpakai · sisa Rp 30.000");
    await expect(page.getByTestId("target-allowance")).toContainText("Sisa 22 hari");
    await expect(page.getByTestId("target-allowance")).toContainText("Rp 1.363"); // 30.000 / 22
    await expect(page.getByTestId("target-forecast")).toHaveText("Perkiraan akhir bulan: Rp 217.000 (di atas target)");
    await page.locator('[data-lazy-slot="daily"]').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-chart="daily"] [data-line="allow"]')).toHaveCount(1); // garis jatah harian muncul
    await expect(page.getByTestId("daily-summary")).toContainText("Jatah harian Rp 3.225"); // 100.000 / 31
    await expect(page.locator("progress.dc-progress").first()).toHaveAttribute("data-level", "ok");

    // tepat 80%: peringatan pertama, dengan sisa
    await page.getByRole("link", { name: "Catat", exact: true }).click();
    await quickAdd(page, { cat: "out-makan", amount: ["1", "0", "000"] });
    await expect(page.locator(".dc-toast")).toContainText("Hampir sampai target: sisa Rp 20.000");

    // 85%: ambang 80% tidak diulang
    await quickAdd(page, { cat: "out-makan", amount: ["5", "000"] });
    await expect(page.locator(".dc-toast")).not.toContainText("Hampir sampai");
    await expect(page.locator(".dc-toast")).not.toContainText("terlewati");

    // penanda tersimpan di vault: muat ulang tidak mengulang peringatan
    await page.waitForTimeout(1500); // beri waktu PUT vault (penanda peringatan) selesai
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();
    await quickAdd(page, { cat: "out-makan", amount: ["1", "000"] });
    await expect(page.locator(".dc-toast")).not.toContainText("Hampir sampai");

    // melewati 100%: "Target terlewati Rp 6.000" (85.000 + 1.000 + 20.000 = 106.000)
    await quickAdd(page, { cat: "out-makan", amount: ["2", "0", "000"] });
    await expect(page.locator(".dc-toast")).toContainText("Target terlewati Rp 6.000");
    await quickAdd(page, { cat: "out-makan", amount: ["3", "000"] });
    await expect(page.locator(".dc-toast")).not.toContainText("terlewati");

    // kartu: terlewati, nada lembut (bukan merah), jatah harian 0
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByTestId("target-used")).toHaveText("Rp 109.000 dari Rp 100.000");
    await expect(page.getByTestId("target-pct")).toHaveText("109% terpakai · lewat Rp 9.000");
    await expect(page.getByTestId("target-allowance")).toContainText("Rp 0");
    await expect(page.getByTestId("target-note")).toContainText("Target terlewati Rp 9.000");
    await expect(page.locator("progress.dc-progress").first()).toHaveAttribute("data-level", "over");
    const color = await page.getByTestId("target-note").evaluate((el) => getComputedStyle(el).color);
    expect(color).not.toBe("rgb(255, 0, 0)");

    // ganti bulan: target tetap berlaku, peringatan dihitung ulang untuk bulan baru
    await page.clock.setFixedTime(at(2027, 1, 10, 12, 0));
    await page.reload();
    await expect(page.getByTestId("month-label")).toHaveAttribute("data-month", "2027-01");
    await expect(page.getByTestId("target-used")).toHaveText("Rp 0 dari Rp 100.000"); // target tetap, pemakaian baru
    await page.getByRole("link", { name: "Catat", exact: true }).click();
    await quickAdd(page, { cat: "out-makan", amount: ["8", "5", "000"] });
    await expect(page.locator(".dc-toast")).toContainText("Hampir sampai target: sisa Rp 15.000"); // bulan baru: peringatan lagi
    expect(problems).toEqual([]);
  });

  test("tanpa target (0): tanpa kartu progres dan tanpa peringatan; target per kategori memperingatkan sendiri", async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.clock.setFixedTime(at(2026, 12, 3, 12, 0));
    await page.reload();
    await expect(page.getByTestId("greeting")).toBeVisible();
    await expect(page.getByTestId("home-target")).toHaveCount(0);

    await quickAdd(page, { cat: "out-makan", amount: ["5", "0", "000"] });
    await expect(page.locator(".dc-toast")).not.toContainText("target");
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByTestId("target-empty")).toBeVisible();

    // hanya target kategori (total 0): kategori Makan 100.000
    await setTarget(page, "", { "out-makan": "100000" });
    await page.goto("/");
    await expect(page.getByTestId("home-target")).toHaveCount(0); // tidak ada target total
    await quickAdd(page, { cat: "out-makan", amount: ["4", "0", "000"] }); // 90.000 dari 100.000 = 90%
    await expect(page.locator(".dc-toast")).toContainText("Makan: Hampir sampai target: sisa Rp 10.000");
    await quickAdd(page, { cat: "out-transport", amount: ["9", "000"] });
    await expect(page.locator(".dc-toast")).not.toContainText("Hampir sampai"); // kategori lain tanpa target

    // total diset, lalu dihapus (0): kartu kembali kosong
    await setTarget(page, "500000");
    await page.goto("/ringkasan");
    await expect(page.getByTestId("target-card")).toBeVisible();
    await expect(page.getByTestId("cat-target-out-makan")).toContainText("Rp 90.000 / Rp 100.000");
    await setTarget(page, "");
    await page.goto("/ringkasan");
    await expect(page.getByTestId("target-used")).toHaveCount(0); // tanpa target total: tidak ada progres total
    await expect(page.getByTestId("cat-target-out-makan")).toContainText("Rp 90.000 / Rp 100.000"); // target kategori tetap tampil
    expect(problems).toEqual([]);
  });
});
