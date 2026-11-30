import { devices, expect, test, type CDPSession, type Page } from "@playwright/test";
import { ctxDefaults, freshUser, makeInvite, newContext, quickAdd, registerFlow } from "./helpers";

// Fase 6: PWA dapat dipasang, service worker tidak menyimpan data dinamis, gerak menghormati
// prefers-reduced-motion, dan anggaran kinerja (PRD 9.2): LCP <= 2,5 dtk pada 4G lambat, CLS <= 0,1, JS awal <= 150 KB gzip.

test.setTimeout(180_000);

const ALLOWED_CACHES = /^(workbox-precache|next-static|static-assets|workbox-runtime)/;

async function swReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

async function cacheReport(page: Page) {
  return page.evaluate(async () => {
    const out: Array<{ cache: string; urls: string[] }> = [];
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      out.push({ cache: name, urls: (await c.keys()).map((r) => new URL(r.url).pathname) });
    }
    return out;
  });
}

test.describe("PWA", () => {
  test("manifest lengkap dan Chromium menilai aplikasi dapat dipasang (tanpa galat installability)", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await page.goto("/masuk");
    await swReady(page);
    const manifest = await (await page.request.get("/manifest.json")).json();
    expect(manifest).toMatchObject({ name: "Kas Harian", short_name: "Kas Harian", start_url: "/", scope: "/", display: "standalone", lang: "id", id: "/" });
    const sizes = (manifest.icons as Array<{ sizes: string; type: string }>).map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.theme_color).toBe(manifest.background_color);
    // ikon benar-benar ada
    for (const i of manifest.icons as Array<{ src: string }>) expect((await page.request.get(i.src)).status()).toBe(200);
    // viewport bisa di-zoom
    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).toContain("width=device-width");
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/);

    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Page.enable");
    await page.reload();
    await swReady(page);
    const res = (await cdp.send("Page.getInstallabilityErrors")) as { installabilityErrors: Array<{ errorId: string }> };
    expect(res.installabilityErrors.map((e) => e.errorId)).toEqual([]);
    await ctx.close();
  });

  test("service worker tidak menyimpan halaman, RSC, atau /api/*; keluar membersihkan cache", async ({ browser }) => {
    const { page, ctx } = await freshUser(browser);
    await swReady(page);
    const sw = await (await page.request.get("/sw.js")).text();
    for (const bad of ['"apis"', '"pages"', '"pages-rsc"', '"start-url"', '"next-data"', "cross-origin"]) expect(sw, `sw.js memuat aturan ${bad}`).not.toContain(bad);

    await quickAdd(page, { cat: "out-makan", amount: ["1", "000"] });
    for (const link of ["Ringkasan", "Riwayat", "Profil"]) {
      await page.getByRole("link", { name: link }).click();
      await expect(page.getByRole("heading", { name: link, level: 1 })).toBeVisible();
    }
    await page.reload();
    await expect(page.getByRole("heading", { name: "Profil", level: 1 })).toBeVisible();

    const check = async (when: string) => {
      for (const c of await cacheReport(page)) {
        expect(c.cache, `${when}: cache ${c.cache} tidak diizinkan`).toMatch(ALLOWED_CACHES);
        for (const u of c.urls) {
          expect(u, `${when}: ${c.cache} menyimpan ${u}`).not.toMatch(/^\/api\//);
          expect(u, `${when}: ${c.cache} menyimpan halaman ${u}`).toMatch(/^\/(_next\/static\/|icon-|manifest|favicon|workbox|sw\.js|worker-)|\.(png|svg|ico|woff2?|js|css)$/);
        }
      }
    };
    await check("saat masuk");

    await page.getByRole("button", { name: "Keluar dari perangkat ini" }).click();
    await page.getByTestId("logout-confirm").click();
    await expect(page).toHaveURL(/\/masuk$/);
    await check("setelah keluar");
    await ctx.close();
  });

  test("prefers-reduced-motion mematikan gerak; tanpa itu transisi 150-250 ms", async ({ browser }) => {
    const motion = await browser.newContext({ ...ctxDefaults, reducedMotion: "no-preference", extraHTTPHeaders: { "x-forwarded-for": "10.40.0.1" } });
    const calm = await browser.newContext({ ...ctxDefaults, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": "10.40.0.2" } });
    const read = async (c: typeof motion) => {
      const p = await c.newPage();
      await p.goto("/masuk");
      await expect(p.getByRole("button", { name: "Masuk" })).toBeVisible();
      return p.evaluate(() => {
        const btn = getComputedStyle(document.querySelector(".dc-btn")!);
        const probe = document.createElement("div");
        probe.className = "dc-skeleton";
        document.body.appendChild(probe);
        const sheetStyle = getComputedStyle(probe);
        const sec = (s: string) => parseFloat(s) * (s.endsWith("ms") ? 0.001 : 1);
        return { transition: sec(btn.transitionDuration.split(",")[0]), shimmer: sec(sheetStyle.animationDuration.split(",")[0]) };
      });
    };
    const m = await read(motion);
    expect(m.transition).toBeGreaterThanOrEqual(0.15);
    expect(m.transition).toBeLessThanOrEqual(0.25);
    expect(m.shimmer).toBeGreaterThan(1); // skeleton bergerak (1,4 dtk) bila gerak diizinkan
    const c = await read(calm);
    expect(c.transition).toBeLessThan(0.001);
    expect(c.shimmer).toBeLessThan(0.001);
    await motion.close();
    await calm.close();
  });
});

// ---------------------------------------------------------------------------
// Anggaran kinerja (PRD 9.2) di ponsel kelas menengah (Pixel 5: layar 393x727) pada "4G lambat" (1,6 Mbps, RTT 150 ms) dan CPU 4x lebih lambat (ponsel kelas menengah)
// ---------------------------------------------------------------------------

const BUDGET = { lcpMs: 2500, cls: 0.1, jsBytes: 150 * 1024 };

async function throttle(cdp: CDPSession) {
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

async function measure(page: Page, cdp: CDPSession, url: string) {
  let jsBytes = 0;
  const scripts = new Map<string, string>();
  cdp.on("Network.responseReceived", (e: { requestId: string; type: string; response: { url: string } }) => {
    if (e.type === "Script") scripts.set(e.requestId, e.response.url);
  });
  // Berat JS = byte isi terkompresi (gzip dari server), tanpa header HTTP.
  const per = new Map<string, number>();
  cdp.on("Network.dataReceived", (e: { requestId: string; encodedDataLength: number }) => {
    if (scripts.has(e.requestId)) {
      jsBytes += e.encodedDataLength;
      per.set(e.requestId, (per.get(e.requestId) ?? 0) + e.encodedDataLength);
    }
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const lcp = await page.evaluate(() => (window as unknown as { __vitals: { lcp: number } }).__vitals.lcp);
  const jsAtLoad = jsBytes; // berat JS awal: diukur SEBELUM menggulir (bagian di bawah layar dimuat belakangan)
  // gulir sampai bawah supaya bagian yang dimuat saat mendekati layar ikut memengaruhi CLS
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  await page.waitForTimeout(1200);
  const cls = await page.evaluate(() => (window as unknown as { __vitals: { cls: number } }).__vitals.cls);
  const vitals = { lcp, cls };
  if (process.env.PERF_DETAIL) console.log(url, [...per.entries()].map(([id, b]) => [b, new URL(scripts.get(id)!).pathname.replace("/_next/static/chunks/", "")] as const).sort((a, b) => b[0] - a[0]).map(([b, u]) => `${(b / 1024).toFixed(1)} ${u}`).join(" | "));
  return { ...vitals, jsBytes: jsAtLoad, scripts: [...scripts.values()].length };
}

test.describe("Kinerja (PRD 9.2)", () => {
  test.describe.configure({ retries: 1 }); // pengukuran waktu di runner bersama bisa berfluktuasi; satu ulang diizinkan

  test("LCP, CLS, dan JS awal memenuhi anggaran: halaman masuk dan Catat", async ({ browser }) => {
    // Muat pertama (tanpa service worker/cache) sebagai pengunjung baru: SW diblokir agar byte jaringan terhitung penuh.
    const ctx = await browser.newContext({ ...devices["Pixel 5"], ...ctxDefaults, serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": "10.41.0.9" } });
    const page = await ctx.newPage();
    await registerFlow(page, await makeInvite());
    await page.addInitScript(() => {
      const v = { lcp: 0, cls: 0 };
      (window as unknown as { __vitals: typeof v }).__vitals = v;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) v.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) v.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const cdp = await ctx.newCDPSession(page);
    await throttle(cdp);

    const home = await measure(page, cdp, "/");
    console.log(`Catat (terautentikasi, tanpa cache): LCP ${Math.round(home.lcp)} ms, CLS ${home.cls.toFixed(3)}, JS ${(home.jsBytes / 1024).toFixed(1)} KB gzip (${home.scripts} skrip)`);
    await expect(page.getByTestId("greeting")).toBeVisible();
    expect(home.lcp, "LCP Catat terukur").toBeGreaterThan(0);
    expect(home.lcp, "LCP Catat").toBeLessThanOrEqual(BUDGET.lcpMs);
    expect(home.cls, "CLS Catat").toBeLessThanOrEqual(BUDGET.cls);
    expect(home.jsBytes, "JS awal Catat").toBeLessThanOrEqual(BUDGET.jsBytes);

    for (const path of ["/ringkasan", "/riwayat", "/profil"]) {
      const m = await measure(page, cdp, path);
      console.log(`${path}: LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)}, JS ${(m.jsBytes / 1024).toFixed(1)} KB gzip`);
      expect(m.lcp, `LCP ${path} terukur`).toBeGreaterThan(0);
      expect(m.lcp, `LCP ${path}`).toBeLessThanOrEqual(BUDGET.lcpMs);
      expect(m.cls, `CLS ${path}`).toBeLessThanOrEqual(BUDGET.cls);
      expect(m.jsBytes, `JS awal ${path}`).toBeLessThanOrEqual(BUDGET.jsBytes);
    }
    await ctx.close();
  });

  test("halaman masuk (publik, tanpa cache) memenuhi anggaran", async ({ browser }) => {
    const ctx = await browser.newContext({ ...devices["Pixel 5"], ...ctxDefaults, serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": "10.41.0.10" } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const v = { lcp: 0, cls: 0 };
      (window as unknown as { __vitals: typeof v }).__vitals = v;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) v.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) v.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const cdp = await ctx.newCDPSession(page);
    await throttle(cdp);
    const m = await measure(page, cdp, "/masuk");
    console.log(`/masuk: LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)}, JS ${(m.jsBytes / 1024).toFixed(1)} KB gzip (${m.scripts} skrip)`);
    expect(m.lcp, "LCP /masuk terukur").toBeGreaterThan(0);
    expect(m.lcp, "LCP /masuk").toBeLessThanOrEqual(BUDGET.lcpMs);
    expect(m.cls, "CLS /masuk").toBeLessThanOrEqual(BUDGET.cls);
    expect(m.jsBytes, "JS awal /masuk").toBeLessThanOrEqual(BUDGET.jsBytes);
    await ctx.close();
  });
});
