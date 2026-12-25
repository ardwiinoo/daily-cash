import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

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

async function measure(page: Page, path: string, ready: string) {
  await page.goto(path, { waitUntil: "load" });
  const target = ready === "numpad" ? page.getByRole("group", { name: "Papan angka" }) : page.getByRole("heading", { name: ready, level: 1 });
  await expect(target).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500); // let late content and the last layout shifts settle
  return page.evaluate(() => (window as unknown as { __m: { lcp: number; cls: number } }).__m);
}

test.describe("Performance is a standing gate", () => {
  test("Signed-in routes stay within CLS and LCP under the phone profile", async ({ page }) => {
    test.setTimeout(180_000);
    await signUp(page);
    await observe(page);
    await throttle(page);
    const rows: string[] = [];
    const bad: string[] = [];
    for (const [path, heading] of [["/", "numpad"], ["/riwayat", "Riwayat"], ["/ringkasan", "Ringkasan"], ["/langganan", "Langganan"], ["/profil", "Profil"]] as const) {
      const m = await measure(page, path, heading);
      rows.push(`${path} lcp=${Math.round(m.lcp)}ms cls=${m.cls.toFixed(3)}`);
      if (m.cls > CLS_MAX) bad.push(`${path} CLS ${m.cls.toFixed(3)} > ${CLS_MAX}`);
      if (m.lcp > LCP_MAX_MS) bad.push(`${path} LCP ${Math.round(m.lcp)}ms > ${LCP_MAX_MS}ms`);
    }
    console.log(`perf: ${rows.join(" | ")}`);
    expect(bad).toEqual([]);
  });

  test("The sign-in screen stays within CLS and LCP", async ({ page }) => {
    await observe(page);
    await throttle(page);
    const m = await measure(page, "/masuk", "Masuk");
    console.log(`perf: /masuk lcp=${Math.round(m.lcp)}ms cls=${m.cls.toFixed(3)}`);
    expect(m.cls).toBeLessThanOrEqual(CLS_MAX);
    expect(m.lcp).toBeLessThanOrEqual(LCP_MAX_MS);
  });
});
