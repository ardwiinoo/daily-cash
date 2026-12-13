import { expect, test, type Page } from "@playwright/test";
import { at, fixClock, freshUser, quickAdd, revealLazy } from "./helpers";

// UI HP (Chrome Android, ~360-412 px): font aplikasi termuat, tanpa gulir mendatar di rute utama.
// SHOTS=<folder> menyimpan tangkapan layar 360 px (untuk laporan; bukan bagian gerbang).
test.setTimeout(120_000);

const ROUTES = [
  { name: "catat", path: "/" },
  { name: "ringkasan", path: "/ringkasan" },
  { name: "riwayat", path: "/riwayat" },
  { name: "profil", path: "/profil" },
  { name: "langganan", path: "/langganan" },
  { name: "kategori", path: "/profil/kategori" },
] as const;

async function overflow(page: Page) {
  return page.evaluate(() => {
    const client = document.documentElement.clientWidth;
    // elemen yang melewati tepi kanan layar: membantu menunjuk sumber (bukan hanya angka total)
    const culprits = [...document.querySelectorAll("main *")]
      .filter((el) => el.getBoundingClientRect().right > client + 1)
      .slice(0, 4)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.getAttribute("class") ?? "").split(" ")[0]}(${Math.round(el.getBoundingClientRect().right)})`);
    return { scroll: document.documentElement.scrollWidth, client, culprits };
  });
}

async function seed(page: Page) {
  await fixClock(page, at(2026, 12, 15, 12, 0));
  await page.reload();
  await expect(page.getByTestId("greeting")).toBeVisible();
  // nominal besar dan catatan panjang: kasus terburuk untuk lebar
  await quickAdd(page, { cat: "out-makan", amount: ["9", "9", "000", "000"], note: "makan siang bersama seluruh keluarga besar di restoran yang sangat jauh" });
  await quickAdd(page, { cat: "out-transport", amount: ["1", "2", "5", "000"] });
  await quickAdd(page, { cat: "out-hiburan", amount: ["4", "5", "000"] });
  await quickAdd(page, { cat: "out-tagihan", amount: ["3", "0", "000"] });
}

for (const width of [360, 390]) {
  test(`tanpa gulir mendatar di semua rute utama (${width} px) dan font aplikasi termuat`, async ({ browser }) => {
    const { page, problems } = await freshUser(browser);
    await page.setViewportSize({ width, height: 780 });
    await seed(page);
    const shots = process.env.SHOTS;

    for (const r of ROUTES) {
      await page.goto(r.path);
      await expect(page.locator("main.dc-app h1")).toBeVisible();
      if (r.name === "ringkasan") {
        await expect(page.locator('[data-chart="donut"]')).toBeVisible();
        await revealLazy(page, "daily", "paired");
        await expect(page.locator('[data-chart="daily"]')).toBeVisible(); // ukur setelah SEMUA chart tergambar
        await expect(page.locator('[data-chart="paired"]')).toBeVisible();
      }
      if (r.name === "profil") {
        await revealLazy(page, "reminder", "data");
        await expect(page.getByTestId("reminder")).toBeVisible();
      }
      const o = await overflow(page);
      expect(o.scroll, `${r.name} @${width}: scrollWidth ${o.scroll} > clientWidth ${o.client}; penyebab: ${o.culprits.join(", ")}`).toBeLessThanOrEqual(o.client);

      if (shots && width === 360) {
        // viewport setinggi isi supaya bilah navigasi tetap di bawah (bukan melayang di tengah gambar)
        const h = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width, height: h });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${shots}/${r.name}-360.png` });
        await page.setViewportSize({ width, height: 780 });
      }
    }

    // font aplikasi (bukan serif bawaan): variabel next/font terpasang di <html> dan fontnya benar-benar termuat
    const f = await page.evaluate(async () => {
      await document.fonts.ready;
      const family = getComputedStyle(document.body).fontFamily;
      return { family, loaded: [...document.fonts].filter((x) => x.status === "loaded").map((x) => x.family) };
    });
    expect(f.family).toMatch(/Plus Jakarta Sans/);
    expect(f.loaded.join(" ")).toMatch(/Plus Jakarta Sans/);
    expect(problems).toEqual([]);
  });
}

test("chip tanggal: Pilih tanggal menampilkan tanggal terpilih dan bisa kembali ke Hari ini", async ({ browser }) => {
  const { page, problems } = await freshUser(browser);
  await page.setViewportSize({ width: 360, height: 780 });
  await fixClock(page, at(2026, 11, 30, 12, 0));
  await page.reload();
  await expect(page.getByTestId("date-pick")).toHaveText("Pilih tanggal");
  await page.getByTestId("date-input").fill("2026-11-12");
  await expect(page.getByTestId("date-pick")).toHaveText("12 Nov 2026");
  await expect(page.getByTestId("date-pick")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("date-today").click();
  await expect(page.getByTestId("date-pick")).toHaveText("Pilih tanggal");
  expect(problems).toEqual([]);
});

test("pengingat tanpa VAPID: satu kalimat netral, tanpa kartu kuning dan kontrol jadwal", async ({ browser }) => {
  const { page, problems } = await freshUser(browser);
  await page.route("**/api/reminder", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, vapidPublicKey: null } });
  });
  await page.goto("/profil");
  await revealLazy(page, "reminder");
  await expect(page.getByTestId("reminder-unconfigured")).toHaveText("Pengingat harian belum tersedia di server ini.");
  await expect(page.locator(".dc-alert")).toHaveCount(0);
  await expect(page.getByTestId("reminder-enable")).toHaveCount(0);
  await expect(page.getByTestId("reminder-about")).toHaveCount(0);
  expect(problems).toEqual([]);
});
