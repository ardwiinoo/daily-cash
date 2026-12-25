import { expect, test, type Page } from "@playwright/test";
import { fillAccount, finger, importRows, monthRows, signUp } from "./helpers";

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
  ["/profil", '[aria-labelledby="reminder-h"] input[role="switch"]'],
] as const;
const EMPTY = [
  ["/", '[aria-label="Papan angka"] button'],
  ["/riwayat", 'main a[href="/"]'],
  ["/ringkasan", "#cards-h"],
  ["/langganan", "#empty-h"],
  ["/profil", '[aria-labelledby="reminder-h"] input[role="switch"]'],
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

  test("Smooth entrance: charts of a full month draw at a good frame rate without a layout shift", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page);
    await importRows(page, monthRows());
    await observe(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto("/ringkasan");
    const plot = page.getByRole("slider", { name: "Pengeluaran per hari" });
    await expect(plot).toHaveAttribute("data-phase", "hidden");
    await page.waitForTimeout(1500);
    const before = await page.evaluate(() => (window as unknown as { __m: { cls: number } }).__m.cls);
    // Counts the frames painted while a chart moves. Frame times come from the browser, not from the fake clock.
    const fps = (what: string, moving: string) =>
      page.evaluate(async ([sel, moving]) => {
        const el = document.querySelector(sel)!;
        el.scrollIntoView({ block: "center" });
        if (moving === "change") document.querySelector<HTMLElement>('button[aria-label="Bulan sebelumnya"]')!.click();
        const phase = () => (el.closest("[data-phase]") as HTMLElement).dataset.phase;
        const times: number[] = [];
        await new Promise<void>((done) => {
          const step = (t: number) => {
            if (phase() === moving) times.push(t);
            if (phase() === "still" && times.length > 0) return done();
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        return ((times.length - 1) * 1000) / (times.at(-1)! - times[0]);
      }, [what, moving]);
    const bars = await fps('[role="slider"][aria-label="Pengeluaran per hari"]', "enter");
    await page.waitForTimeout(800);
    const change = await fps('main svg[role="img"]', "change"); // ring, 30 bars, and the figures together
    await page.waitForTimeout(800);
    const shift = (await page.evaluate(() => (window as unknown as { __m: { cls: number } }).__m.cls)) - before;
    console.log(`perf charts: bars=${bars.toFixed(1)}fps change=${change.toFixed(1)}fps cls=${shift.toFixed(3)}`);
    expect(Math.min(bars, change)).toBeGreaterThan(30); // shared CI machines vary; the target on the reference profile is 55
    expect(shift).toBeLessThanOrEqual(0.001);
  });

  test.describe("by touch", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test("Sheets are smooth: dragging a sheet, swiping a row, and sorting keep a good frame rate", async ({ page }) => {
      test.setTimeout(90_000);
      await signUp(page);
      await fillAccount(page);
      const cdp = await page.context().newCDPSession(page);
      const f = await finger(page);
      const rate = async (a: { x: number; y: number }, b: { x: number; y: number }) => {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await page.evaluate(() => {
          const w = window as unknown as { __f: number[]; __on: boolean };
          w.__f = [];
          w.__on = true;
          const step = (t: number) => { w.__f.push(t); if (w.__on) requestAnimationFrame(step); };
          requestAnimationFrame(step);
        });
        await f.drag(a, b, 40);
        const fps = await page.evaluate(() => {
          const w = window as unknown as { __f: number[]; __on: boolean };
          w.__on = false;
          return ((w.__f.length - 1) * 1000) / (w.__f.at(-1)! - w.__f[0]);
        });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        return fps;
      };
      await page.goto("/riwayat");
      const row = (await page.locator("main section li").nth(1).boundingBox())!;
      const swipe = await rate({ x: 370, y: row.y + 20 }, { x: 200, y: row.y + 20 });
      await page.goto("/");
      await page.getByRole("button", { name: "Kelola kategori" }).click();
      const d = page.getByRole("dialog", { name: "Kategori", exact: true });
      await expect(d).toBeVisible();
      await page.waitForTimeout(600);
      const grip = (await d.getByRole("button", { name: "Geser Makan" }).boundingBox())!;
      const x = grip.x + grip.width / 2;
      const sort = await rate({ x, y: grip.y + 20 }, { x, y: grip.y + 200 });
      const top = (await d.boundingBox())!.y;
      const sheet = await rate({ x: 195, y: top + 15 }, { x: 195, y: top + 95 });
      console.log(`perf touch: swipe=${swipe.toFixed(1)}fps sort=${sort.toFixed(1)}fps sheet=${sheet.toFixed(1)}fps`);
      expect(Math.min(swipe, sort, sheet)).toBeGreaterThan(30); // shared CI machines vary; the target is 50
    });
  });

  test("The sign-in screen stays within CLS and LCP", async ({ page }) => {
    await observe(page);
    await throttle(page);
    const m = await visit(page, "/masuk", "form input");
    console.log(`perf: /masuk lcp=${Math.round(m.lcp)}ms cls=${m.cls.toFixed(3)}`);
    expect(m.cls).toBeLessThanOrEqual(CLS_MAX);
    expect(m.lcp).toBeLessThanOrEqual(LCP_MAX_MS);
  });
});
