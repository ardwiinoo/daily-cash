import { expect, test, type Page } from "@playwright/test";
import { fillAccount, signUp } from "./helpers";

// Mid-range phone on slow 4G: CPU slowed 4x, about 1.6 Mbps down, 150 ms round trip.
const LCP_MAX_MS = 2500;
const CLS_MAX = 0.1;

test.describe.configure({ retries: 1 });

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
}

async function observe(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __t0: number }).__t0 = performance.now();
    const m = { lcp: 0, cls: 0 };
    (window as unknown as { __m: typeof m }).__m = m;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) m.lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) m.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** Time counts from the first script of the page, because the fake clock shifts `performance.now`. */
/** Loads a screen and reports LCP, CLS, and when its real content (not the title or a placeholder) was there. */
async function visit(page: Page, path: string, usable: string) {
  await page.goto(path, { waitUntil: "commit" });
  const at = await page.waitForFunction((sel) => (document.querySelector(sel) ? performance.now() - (window as unknown as { __t0: number }).__t0 : false), usable, { polling: "raf", timeout: 20_000 });
  const ms = (await at.jsonValue()) as number;
  await page.waitForLoadState("load");
  await page.waitForTimeout(1200); // let late content and the last layout shifts settle
  return { usable: ms, ...(await page.evaluate(() => (window as unknown as { __m: { lcp: number; cls: number } }).__m)) };
}

/** What counts as "usable" on each screen of a filled account. */
const FILLED = [
  ["/", '[aria-label="Papan angka"] button'],
  ["/riwayat", "main section li button"],
  ["/ringkasan", 'main svg[role="img"]'],
  ["/langganan", '[id="g-overdue"], [id="g-pending"]'],
  ["/profil", '[aria-labelledby="reminder-h"] input[type="time"]'],
] as const;
const EMPTY = [
  ["/", '[aria-label="Papan angka"] button'],
  ["/riwayat", 'main a[href="/"]'],
  ["/ringkasan", "#cards-h"],
  ["/langganan", "#empty-h"],
  ["/profil", '[aria-labelledby="reminder-h"] input[type="time"]'],
] as const;

test.describe("Performance is a standing gate", () => {
  for (const [state, screens] of [["empty", EMPTY], ["filled", FILLED]] as const) {
    test(`Stable layout with data: ${state} account stays within CLS and LCP under the phone profile`, async ({ page }) => {
      test.setTimeout(180_000);
      await signUp(page);
      if (state === "filled") await fillAccount(page);
      await observe(page);
      await throttle(page);
      const rows: string[] = [];
      const bad: string[] = [];
      for (const [path, usable] of screens) {
        const m = await visit(page, path, usable);
        rows.push(`${path} lcp=${Math.round(m.lcp)} usable=${Math.round(m.usable)} cls=${m.cls.toFixed(3)}`);
        if (m.cls > CLS_MAX) bad.push(`${path} CLS ${m.cls.toFixed(3)} > ${CLS_MAX}`);
        if (m.lcp > LCP_MAX_MS) bad.push(`${path} LCP ${Math.round(m.lcp)}ms > ${LCP_MAX_MS}ms`);
      }
      console.log(`perf ${state}: ${rows.join(" | ")}`);
      expect(bad).toEqual([]);
    });
  }

  test("The sign-in screen stays within CLS and LCP", async ({ page }) => {
    await observe(page);
    await throttle(page);
    const m = await visit(page, "/masuk", "form input");
    console.log(`perf: /masuk lcp=${Math.round(m.lcp)}ms cls=${m.cls.toFixed(3)}`);
    expect(m.cls).toBeLessThanOrEqual(CLS_MAX);
    expect(m.lcp).toBeLessThanOrEqual(LCP_MAX_MS);
  });
});
