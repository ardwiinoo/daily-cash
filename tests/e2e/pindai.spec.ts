import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { axe, db, importRows, newDevice, noSideways, NOW, openCatat, record, settle, signIn, signUp, typeAmount } from "./helpers";

test.use({ viewport: { width: 360, height: 740 } });

const sheet = (page: Page, name = "Pindai struk") => page.getByRole("dialog", { name, exact: true });
const button = (page: Page) => page.getByRole("button", { name: "Pindai struk", exact: true });
const vaultSaved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT" && r.ok());
const resets_at = "2026-12-12T17:00:00.000Z";
const quota = (used = 2, user_used = 0) => ({ used, cap: 25, user_used, user_cap: 3, resets_at });
const answer = (over = {}) => ({ total: 45000, tanggal: "2026-12-12", toko: "Toko Uji", keyakinan: "tinggi", quota: quota(3, 1), ...over });

/** A JPEG drawn in the browser, with an EXIF block that holds a marker where a place would be. */
async function photo(page: Page, width = 600, height = 800) {
  const base64 = await page.evaluate(([w, h]) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "black";
    g.font = `${h / 12}px sans-serif`;
    g.fillText("TOKO UJI", w / 10, h / 4);
    g.fillText("TOTAL 45.000", w / 10, h / 2);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, [width, height] as const);
  const plain = Buffer.from(base64, "base64");
  const exif = Buffer.from("Exif\0\0GPS-RAHASIA", "latin1");
  const head = Buffer.from([0xff, 0xe1, 0, exif.length + 2]);
  return { name: "struk.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([plain.subarray(0, 2), head, exif, plain.subarray(2)]) };
}

async function agree(page: Page) {
  await button(page).click();
  const saved = vaultSaved(page);
  await sheet(page, "Sebelum memindai struk").getByRole("button", { name: "Setuju dan lanjut" }).click();
  await saved;
  await expect(sheet(page)).toBeVisible();
}

const choose = async (page: Page, file: Awaited<ReturnType<typeof photo>>) => {
  const input = sheet(page).getByLabel("Pilih foto");
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
};

/** Everything this site keeps on the device, as one text. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const out: unknown[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const { name } of await indexedDB.databases()) {
      const d = await new Promise<IDBDatabase>((ok, no) => Object.assign(indexedDB.open(name!), { onsuccess(this: IDBOpenDBRequest) { ok(this.result); }, onerror: no }));
      for (const s of d.objectStoreNames) {
        const rows = await new Promise<unknown[]>((ok) => Object.assign(d.transaction(s).objectStore(s).getAll(), { onsuccess(this: IDBRequest<unknown[]>) { ok(this.result); } }));
        out.push(JSON.stringify(rows, (_, v) => (v instanceof Blob ? "BLOB" : v)));
      }
      d.close();
    }
    for (const name of await caches.keys()) out.push(...(await (await caches.open(name)).keys()).map((r) => r.url));
    return out.join("\n");
  });

test.describe("The entry point does not crowd Catat", () => {
  test("Same height on a small phone; nothing is asked before it is needed", async ({ page }) => {
    await signUp(page);
    const asked: string[] = [];
    let code = "";
    page.on("request", (r) => void (r.url().includes("/api/scan") && asked.push(r.url())));
    page.on("response", async (r) => {
      if (r.url().endsWith(".js")) code += await r.text().catch(() => "");
    });
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 740 });
      await openCatat(page);
      await settle(page);
      const places = async () => [await page.getByRole("group", { name: "Papan angka" }).boundingBox(), await page.getByRole("button", { name: "Simpan", exact: true }).boundingBox()];
      const box = (await button(page).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      const toggle = (await page.getByRole("button", { name: "Keluar", exact: true }).boundingBox())!;
      const toggle2 = (await page.getByRole("button", { name: "Masuk", exact: true }).boundingBox())!;
      expect(toggle2.y).toBe(toggle.y);
      expect(Math.abs(box.y + box.height / 2 - toggle.y - toggle.height / 2)).toBeLessThan(2);
      expect(await noSideways(page)).toBe(true);
      const withButton = await places();
      await button(page).evaluate((b) => b.remove()); // the same page as with scanning switched off
      expect(await places()).toEqual(withButton);
    }
    expect(asked).toEqual([]);
    expect(code.length).toBeGreaterThan(1000);
    expect(code).not.toContain("Sebelum memindai struk");
  });
});

test.describe("Consent before the first photo", () => {
  test("First use, declining, agreeing once also for another device, and withdrawing", async ({ page, browser }) => {
    const words = await signUp(page);
    await openCatat(page);
    await typeAmount(page, "1500");
    await button(page).click();
    const ask = sheet(page, "Sebelum memindai struk");
    await expect(ask).toContainText("layanan AI pihak ketiga");
    await expect(ask).toContainText("Server kami tidak menyimpan foto");
    await expect(ask.locator('input[type="file"]')).toHaveCount(0);
    await ask.getByRole("button", { name: "Isi manual" }).click();
    await expect(ask).toHaveCount(0);
    await expect(page.getByTestId("amount")).toContainText("1.500");
    await button(page).click();
    await expect(ask).toBeVisible(); // declining stored nothing
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await agree(page);
    await sheet(page).getByRole("button", { name: "Isi manual" }).click();

    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await openCatat(second);
    await button(second).click();
    await expect(sheet(second).getByLabel("Ambil foto")).toHaveAttribute("capture", "environment");
    await other.close();

    await page.goto("/profil");
    const allow = page.getByRole("switch", { name: "Izinkan pindai struk" });
    await expect(allow).toBeChecked();
    await expect(page.getByText("satu-satunya pengecualian dari enkripsi")).toBeVisible();
    const saved = vaultSaved(page);
    await allow.click();
    await saved;
    await openCatat(page);
    await button(page).click();
    await expect(ask).toBeVisible();
  });

  test("Consent cannot be saved: a connection is needed and no photo can be chosen", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await page.route("**/api/vault", (r) => (r.request().method() === "PUT" ? r.abort() : r.fallback()));
    await button(page).click();
    const ask = sheet(page, "Sebelum memindai struk");
    await ask.getByRole("button", { name: "Setuju dan lanjut" }).click();
    await expect(ask.getByRole("alert")).toContainText("Butuh koneksi");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
  });
});

test.describe("Review before saving", () => {
  test("Edit and save through the real server; the count goes down; names, amount, and shop stay out of requests and database", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-12-01,keluar,PenandaKategori,20000,Toko Uji", "2026-12-02,keluar,PenandaKategori,20000,toko uji", "2026-12-03,keluar,Makan,20000,Toko Uji"]);
    await openCatat(page);
    await agree(page);
    await expect(sheet(page)).toContainText("Jatahmu: 3 dari 3 lagi.");

    const sent: Request[] = [];
    page.on("request", (r) => void (r.method() !== "GET" && sent.push(r)));
    // The test tool cannot see a body that is a Blob, so the page keeps a copy of what it sends.
    await page.evaluate(() => {
      const real = window.fetch;
      window.fetch = async (url, init) => {
        if (init?.body instanceof Blob) (window as unknown as { sent: number[] }).sent = [...new Uint8Array(await init.body.arrayBuffer())];
        return real(url, init);
      };
    });
    await choose(page, await photo(page, 4000, 3000));
    const review = sheet(page, "Periksa hasil pindai");
    await expect(review.getByLabel("Nominal (Rp)")).toHaveValue(/45\.000/);
    await expect(review.getByLabel("Catatan (boleh kosong)")).toHaveValue("Toko Uji");
    await expect(review.getByRole("button", { name: /Kategori/ })).toContainText("PenandaKategori"); // learned from history

    const scans = sent.filter((r) => r.url().endsWith("/api/scan"));
    expect(scans).toHaveLength(1);
    const body = Buffer.from(await page.evaluate(() => (window as unknown as { sent: number[] }).sent));
    expect([...body.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    expect(body.length).toBeLessThanOrEqual(1_572_864);
    expect(body.includes("Exif") || body.includes("GPS-RAHASIA")).toBe(false);
    expect(jpegSize(body)).toEqual([1280, 960]);

    await review.getByLabel("Nominal (Rp)").fill("47500");
    await review.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Tersimpan." })).toBeVisible();
    await expect(review).toHaveCount(0);
    for (const r of sent) expect(`${r.url()} ${r.postDataBuffer()?.toString("latin1") ?? ""}`).not.toMatch(/PenandaKategori|47\.?500|Toko Uji/i);
    const rows = await db((c) => c.query("select to_jsonb(e)::text as t from entries e union all select to_jsonb(v)::text from vault v union all select to_jsonb(s)::text from scan_usage_user s"));
    expect(rows.rows.map((r) => r.t).join()).not.toMatch(/Toko Uji|PenandaKategori/i);

    await button(page).click();
    await expect(sheet(page)).toContainText("Jatahmu: 2 dari 3 lagi.");
    await sheet(page).getByRole("button", { name: "Isi manual" }).click();
    await page.goto("/riwayat");
    await expect(page.getByText(/47\.500/).first()).toBeVisible();
    await expect(page.getByText("Toko Uji", { exact: true })).toHaveCount(3);
  });

  test("Nothing is saved by itself, a missing date is said, and by hand continues where it was", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    await typeAmount(page, "1500");
    await agree(page);
    let entries = 0;
    page.on("request", (r) => void (r.url().includes("/api/entries") && r.method() !== "GET" && entries++));
    await page.route("**/api/scan", (r) => r.fulfill({ json: answer({ tanggal: null, keyakinan: "rendah", toko: "<b>PENANDA-STRUK</b>" }) }));
    await choose(page, await photo(page));
    const review = sheet(page, "Periksa hasil pindai");
    await expect(review).toContainText("Tanggal di struk tidak terbaca");
    await expect(review).toContainText("Hasilnya kurang yakin");
    await expect(review.getByRole("button", { name: /Tanggal/ })).toContainText("12 Des");
    await expect(review.getByLabel("Catatan (boleh kosong)")).toHaveValue("<b>PENANDA-STRUK</b>"); // shown literally
    await expect(review.getByRole("button", { name: /Kategori/ })).toContainText("Makan"); // nothing known: the one on Catat
    await page.keyboard.press("Escape");
    await expect(review.getByRole("alert")).toContainText("Buang perubahan?");
    await review.getByRole("button", { name: "Lanjut mengisi" }).click();
    await review.getByRole("button", { name: "Isi manual" }).click();
    await expect(review).toHaveCount(0);
    await expect(page.getByTestId("amount")).toContainText("1.500");
    expect(entries).toBe(0);
    expect(await kept(page)).not.toMatch(/PENANDA-STRUK|BLOB|api\/scan/);
  });
});

test.describe("Remaining quota is visible in the sheet", () => {
  test("Shared count, used up, and quota that cannot be read", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    let reply: (r: Route) => Promise<void> = (r) => r.fulfill({ json: quota(2) });
    await page.route("**/api/scan/quota", (r) => reply(r));
    await agree(page);
    const s = sheet(page);
    await expect(s).toContainText("Sisa 23/25 hari ini");
    const again = async () => {
      await s.getByRole("button", { name: "Isi manual" }).click();
      await expect(s).toHaveCount(0);
      await button(page).click();
    };
    const off = async () => {
      await expect(s.getByLabel("Ambil foto")).toBeDisabled();
      await expect(s.getByLabel("Pilih foto")).toBeDisabled();
    };
    reply = (r) => r.fulfill({ json: quota(3, 3) });
    await again();
    await expect(s).toContainText("Sisa 22/25 hari ini");
    await expect(s).toContainText("Jatahmu hari ini sudah habis. Besok bisa dipakai lagi.");
    await off();
    reply = (r) => r.fulfill({ status: 500, json: { error: "internal" } });
    await again();
    await expect(s).toContainText("Belum bisa mengecek sisa jatah");
    await off();
    reply = (r) => r.fulfill({ json: quota(4) });
    await s.getByRole("button", { name: "Coba lagi" }).click();
    await expect(s).toContainText("Sisa 21/25 hari ini");
    await expect(s.getByLabel("Pilih foto")).toBeEnabled();
  });
});

test.describe("Progress and failure are clear", () => {
  test("Not an image, offline, cancel with a late answer, and every problem has a way on", async ({ page, context }) => {
    await signUp(page);
    await openCatat(page);
    await agree(page);
    let scans = 0;
    let reply: (r: Route) => Promise<void> = (r) => r.abort();
    await page.route("**/api/scan", (r) => { scans++; return reply(r); });

    await choose(page, { name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("bukan gambar") });
    await expect(sheet(page, "Foto belum bisa dibuka")).toContainText("Jatahmu tidak berkurang");
    expect(scans).toBe(0);
    await page.getByRole("button", { name: "Pindai ulang" }).click();

    await context.setOffline(true);
    await expect(sheet(page)).toContainText("Kamu sedang offline");
    await expect(sheet(page).getByLabel("Pilih foto")).toBeDisabled();
    await context.setOffline(false);

    let late = () => {};
    reply = (r) => new Promise<void>((done) => { late = () => void r.fulfill({ json: answer() }).catch(() => undefined).then(() => done()); });
    const file = await photo(page);
    await choose(page, file);
    await expect(sheet(page, "Membaca struk").getByRole("status")).toHaveText("Membaca struk…");
    await expect.poll(() => scans).toBe(1);
    await page.getByRole("button", { name: "Batalkan" }).click();
    await expect(sheet(page)).toBeVisible();
    late();
    await page.waitForTimeout(500);
    await expect(sheet(page)).toBeVisible();

    const problems: [number, string, string, string | null][] = [
      [503, "scan_busy", "Belum bisa dibaca", "Coba lagi"],
      [422, "scan_unreadable", "Struk belum terbaca", "Pindai ulang"],
      [429, "scan_quota_user", "Jatahmu sudah habis", null],
      [429, "scan_quota_global", "Jatah hari ini habis", null],
      [429, "rate_limited", "Istirahat dulu ya", null],
    ];
    for (const [status, error, title, next] of problems) {
      reply = (r) => r.fulfill({ status, json: { error } });
      await choose(page, file);
      const s = sheet(page, title);
      await expect(s.getByRole("alert")).toBeVisible();
      await expect(s.getByRole("button", { name: /Coba lagi|Pindai ulang/ })).toHaveCount(next ? 1 : 0);
      if (error === "scan_busy") {
        reply = (r) => r.fulfill({ json: answer() });
        await s.getByRole("button", { name: "Coba lagi" }).click();
        await sheet(page, "Periksa hasil pindai").getByRole("button", { name: "Pindai ulang" }).click();
      } else {
        await s.getByRole("button", { name: "Isi manual" }).click();
        await expect(s).toHaveCount(0);
        await button(page).click();
      }
    }
    await sheet(page).getByRole("button", { name: "Isi manual" }).click();
    await record(page, { amount: "2000", category: "Makan" });
  });
});

test.describe("Scan UI is accessible and within budget", () => {
  test("Every state passes axe at 320 px, and nothing moves with reduced motion", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signUp(page);
    await openCatat(page);
    const check = async (name: string) => {
      await expect(page.locator("dialog[open]")).toBeVisible();
      await page.screenshot({ path: `screens/pindai-${name}.png` });
      expect(await axe(page), name).toEqual([]);
      expect(await noSideways(page), name).toBe(true);
    };
    await settle(page);
    await page.screenshot({ path: "screens/pindai-catat.png" });
    await button(page).click();
    await expect(sheet(page, "Sebelum memindai struk")).toBeVisible();
    await check("izin");
    await page.keyboard.press("Escape");
    let q = quota(2);
    await page.route("**/api/scan/quota", (r) => r.fulfill({ json: q }));
    await agree(page);
    await expect(sheet(page)).toContainText("Sisa 23/25");
    await check("pilih");
    q = quota(25, 1);
    await sheet(page).getByRole("button", { name: "Isi manual" }).click();
    await expect(sheet(page)).toHaveCount(0);
    await button(page).click();
    await expect(sheet(page)).toContainText("Jatah bersama sudah habis");
    await check("habis");
    q = quota(2);
    await sheet(page).getByRole("button", { name: "Isi manual" }).click();
    await expect(sheet(page)).toHaveCount(0);
    await button(page).click();
    let finish: (error?: string) => void = () => {};
    await page.route("**/api/scan", (r) => new Promise<void>((done) => { finish = (error) => void r.fulfill(error ? { status: 503, json: { error } } : { json: answer({ keyakinan: "rendah", tanggal: null }) }).then(() => done()); }));
    await choose(page, await photo(page));
    await expect(page.getByAltText("Foto strukmu")).toBeVisible();
    await check("membaca");
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    finish("scan_busy");
    await expect(sheet(page, "Belum bisa dibaca")).toBeVisible();
    await check("gagal");
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect(sheet(page, "Membaca struk")).toBeVisible();
    await page.waitForTimeout(300);
    finish();
    await expect(sheet(page, "Periksa hasil pindai")).toBeVisible();
    await check("hasil");
    await page.setViewportSize({ width: 1280, height: 800 });
    await check("hasil-lebar");
  });
});

/** Width and height from the first frame header of a JPEG. */
function jpegSize(b: Buffer): number[] {
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  return [];
}
