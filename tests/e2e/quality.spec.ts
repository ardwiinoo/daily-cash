import { expect, test, type Page } from "@playwright/test";
import { axe, openCatat, openSettings, record, signUp, typeAmount, pickDate, unfold } from "./helpers";

const NOW = new Date("2026-12-12T03:00:00Z"); // 10:00 on 12 December 2026 in Jakarta

/** Touch targets (44 px), field size (16 px) and axe for the current screen state. Returns readable findings. */
async function audit(page: Page, label: string): Promise<string[]> {
  const found: string[] = [];
  for (const v of await axe(page)) found.push(`${label}: axe ${v.id} (${v.nodes.length})`);
  const small = await page.evaluate(() => {
    const out: string[] = [];
    const dlg = document.querySelector("dialog[open]");
    for (const el of document.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"]')) {
      if (dlg && !dlg.contains(el)) continue; // behind a modal sheet
      if (el.closest('[aria-hidden="true"], [inert]')) continue;
      if (el.tagName === "A" && el.closest("p")) continue; // inline links inside a sentence
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      let box: Element = el;
      if (el instanceof HTMLInputElement && ["checkbox", "radio", "file"].includes(el.type)) box = el.closest("label") ?? el;
      const r = box.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) continue;
      if (r.width < 43.5 || r.height < 43.5) out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || el.id || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (const el of document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]), select, textarea')) {
      if (dlg && !dlg.contains(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (parseFloat(cs.fontSize) < 16) out.push(`field "${(el.getAttribute("aria-label") || el.id).slice(0, 30)}" font ${cs.fontSize}`);
    }
    return out;
  });
  for (const s of small) found.push(`${label}: ${s}`);
  return found;
}

async function closeSheet(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}
const nav = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  // The rows fade in once their data is here; measuring colors before that says nothing.
  await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
};

test.describe("Accessibility is a standing gate", () => {
  for (const [width, height] of [[360, 740], [1280, 800]])
  test(`Axe sweep, touch targets, and field sizes on every signed-in screen and sheet at ${width} px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height });
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    const findings: string[] = [];
    const check = async (label: string) => void findings.push(...(await audit(page, label)));

    await openCatat(page);
    await check("Catat kosong");
    await openSettings(page);
    await expect(page.getByRole("dialog", { name: /kategori/i })).toBeVisible();
    await check("Catat · kategori");
    await closeSheet(page);
    await record(page, { amount: "15000", note: "bakso uji", category: "Makan" });
    await record(page, { amount: "200000", type: "Masuk", day: "Kemarin" });
    await check("Catat terisi");
    for (const part of ["Kategori", "Catatan", "Tanggal"] as const) {
      await unfold(page, part);
      await check(`Catat · ${part} terbuka`);
    }
    await page.getByRole("button", { name: "Tanggal lain" }).click();
    await check("Catat · tanggal lain");
    await page.reload();

    await nav(page, "Riwayat");
    await check("Riwayat dengan data");
    await page.getByRole("button", { name: /bakso uji/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check("Riwayat · ubah");
    await closeSheet(page);

    await nav(page, "Ringkasan");
    await expect(page.getByRole("heading", { name: "Pengeluaran per kategori" })).toBeVisible();
    await check("Ringkasan dengan data");
    await page.getByRole("button", { name: "Atur target" }).click();
    await expect(page.getByRole("dialog", { name: "Atur target" })).toBeVisible();
    await check("Ringkasan · target");
    await closeSheet(page);
    await page.getByRole("button", { name: "Bulan sebelumnya" }).click();
    await check("Ringkasan bulan lalu");

    await nav(page, "Langganan");
    await expect(page.getByRole("heading", { name: "Belum ada langganan" })).toBeVisible();
    await check("Langganan kosong");
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    const d = page.getByRole("dialog", { name: "Tambah langganan" });
    await check("Langganan · tambah");
    await d.getByLabel("Nama").fill("Netflix Uji");
    await d.getByLabel("Nominal (Rp)").fill("186000");
    await d.getByLabel("Tanggal tagihan (1–31)").fill("5");
    await pickDate(d, "Mulai", "2026-12-01");
    await d.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("status")).toContainText("Langganan tersimpan.");
    await check("Langganan dengan data");
    await page.getByRole("button", { name: "Ubah nominal atau tanggal Netflix Uji" }).click();
    await expect(page.getByRole("dialog", { name: "Bayar Netflix Uji" })).toBeVisible();
    await check("Langganan · bayar");
    await closeSheet(page);

    await nav(page, "Profil");
    await expect(page.getByRole("heading", { name: "Pengingat harian", level: 2 })).toBeVisible();
    await check("Profil");
    for (const [button, dialog] of [
      ["Impor CSV", "Impor CSV"],
      ["Hapus semua data", "Hapus semua data?"],
      ["Hapus akun", "Hapus akun?"],
    ] as const) {
      await page.getByRole("button", { name: button, exact: true }).click();
      await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
      await check(`Profil · ${button}`);
      await closeSheet(page);
    }
    expect(findings).toEqual([]);
  });

  test("Public screens and the 404 page", async ({ page }) => {
    const findings: string[] = [];
    await page.goto("/masuk");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    findings.push(...(await audit(page, "Masuk")));
    await page.goto("/daftar");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    findings.push(...(await audit(page, "Daftar")));
    const res = await page.goto("/tidak-ada-halaman-ini");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Halamannya tidak ketemu" })).toBeVisible();
    findings.push(...(await audit(page, "404")));
    await page.getByRole("link", { name: "Ke Catat" }).click();
    await expect(page).toHaveURL(/\/(masuk)?$/);
    expect(findings).toEqual([]);
  });

  test("Zoom is not disabled and every route has a distinct title", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*[01](\.\d+)?\b/);
    const titles: string[] = [];
    for (const [name, path] of [["Catat", "/"], ["Ringkasan", "/ringkasan"], ["Riwayat", "/riwayat"], ["Langganan", "/langganan"], ["Profil", "/profil"]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const t = await page.title();
      expect(t).toMatch(/Kas Harian$/);
      expect(t, name).toContain(name);
      titles.push(t);
    }
    expect(new Set(titles).size).toBe(5);
  });

  test("Reduced motion: opening a sheet runs no animation or transition", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    await openSettings(page);
    const dlg = page.getByRole("dialog", { name: /kategori/i });
    await expect(dlg).toBeVisible();
    const state = await page.evaluate(() => {
      const d = document.querySelector("dialog[open]")!;
      const cs = getComputedStyle(d);
      return { running: document.getAnimations().length, duration: cs.animationDuration, transition: cs.transitionDuration };
    });
    expect(state.running).toBe(0);
    expect(state.duration.split(",").every((x) => parseFloat(x) === 0)).toBe(true);
    expect(state.transition.split(",").every((x) => parseFloat(x) === 0)).toBe(true);
  });

  test("Keyboard only: the record flow is reachable in order and focus is visible", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const nameOf = () =>
      page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return "";
        const cs = getComputedStyle(el);
        const outlined = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
        return `${outlined ? "" : "NOOUTLINE:"}${el.getAttribute("aria-label") || el.textContent?.trim() || el.id}`;
      });
    const order: string[] = [];
    const tabTo = async (name: string) => {
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        const n = await nameOf();
        order.push(n);
        if (n === name) return;
      }
      throw new Error(`never reached ${name}: ${order.join(" > ")}`);
    };
    await tabTo("5");
    await page.keyboard.press("Enter");
    await tabTo("0");
    await page.keyboard.press("Enter");
    await tabTo("Simpan");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText("Tersimpan.");
    expect(order.filter((n) => n.startsWith("NOOUTLINE:"))).toEqual([]);
    expect(order.indexOf("Keluar")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("5")).toBeLessThan(order.indexOf("Simpan"));
  });
});

test.describe("Nothing is cached by the browser on our behalf", () => {
  test("After a full session, Cache Storage is empty and no worker is registered", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    await record(page, { amount: "12000" });
    for (const name of ["Ringkasan", "Riwayat", "Langganan", "Profil"]) await nav(page, name);
    const state = await page.evaluate(async () => ({ caches: await caches.keys(), workers: (await navigator.serviceWorker.getRegistrations()).length }));
    expect(state).toEqual({ caches: [], workers: 0 });
    await page.getByRole("button", { name: /Keluar/ }).first().click();
    await page.waitForURL(/masuk/);
    expect(await page.evaluate(async () => ({ caches: await caches.keys(), workers: (await navigator.serviceWorker.getRegistrations()).length }))).toEqual({ caches: [], workers: 0 });
  });
});

test.describe("Offline limits are stated in the UI", () => {
  test("Offline: another tab explains the limit and stays; recording still works; back online it navigates", async ({ page, context }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    await context.setOffline(true);
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Riwayat" }).click();
    await expect(page.getByRole("status")).toContainText("Pindah halaman butuh koneksi");
    await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
    await typeAmount(page, "5000");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Tersimpan.");
    await context.setOffline(false);
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Riwayat" }).click();
    await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
  });
});
