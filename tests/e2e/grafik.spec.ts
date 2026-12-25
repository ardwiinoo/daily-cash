import { expect, test, type Page } from "@playwright/test";
import { axe, importRows, monthRows, settle, signUp } from "./helpers";

const daily = (page: Page) => page.getByRole("slider", { name: "Pengeluaran per hari" });
const months = (page: Page) => page.getByRole("slider", { name: "Pemasukan dan pengeluaran per bulan" });
const readout = (page: Page, chart: ReturnType<typeof daily>) => chart.locator("xpath=../p").first();
const row = (page: Page, name: string) => page.getByRole("list", { name: "Rincian pengeluaran per kategori" }).getByRole("button", { name });
const ring = (page: Page) => page.locator("[data-phase]", { has: page.getByRole("img", { name: /Pengeluaran per kategori/ }) });
const back = (page: Page) => page.getByRole("button", { name: "Bulan sebelumnya" });
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ready = async (page: Page) => {
  await page.goto("/ringkasan");
  await expect(page.getByText(/^Saldo total/)).toBeVisible(); // every entry is here
};
const point = async (page: Page, chart: ReturnType<typeof daily>, slot: number, of: number) => {
  await chart.scrollIntoViewIfNeeded();
  const b = (await chart.boundingBox())!;
  return { x: b.x + ((slot + 0.5) / of) * b.width, y: b.y + b.height / 2 };
};

test.use({ viewport: { width: 390, height: 844 } });

test.describe("Bar values can be read directly", () => {
  test.use({ hasTouch: true });
  test("Tap a day, a month, drag, scroll from a chart, keyboard, nothing picked; axe passes with selections; nothing moves", async ({ page }) => {
    test.setTimeout(60_000);
    await signUp(page);
    await importRows(page, [...monthRows(), "2026-11-02,masuk,Gaji,5000000,"]);
    await ready(page);
    await expect(readout(page, daily(page))).toHaveText("Sentuh grafik untuk melihat angkanya.");
    const tap = await point(page, daily(page), 4, 31);
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    await settle(page);
    const before = await height();
    await page.touchscreen.tap(tap.x, tap.y);
    await expect(readout(page, daily(page))).toHaveText("5 Desember: Rp 25.000");
    expect(await height()).toBe(before);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, p?: { x: number; y: number }) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: p ? [p] : [] });
    const y0 = await page.evaluate(() => scrollY);
    await touch("touchStart", tap);
    for (const s of [5, 6, 7, 8]) await touch("touchMove", { x: (await point(page, daily(page), s, 31)).x, y: tap.y });
    await touch("touchEnd");
    await expect(readout(page, daily(page))).toHaveText("9 Desember: Rp 45.000");
    expect(await page.evaluate(() => scrollY)).toBe(y0);

    await touch("touchStart", tap); // an upward swipe scrolls and leaves the choice as it was
    for (let i = 1; i <= 8; i++) await touch("touchMove", { x: tap.x, y: tap.y - i * 25 });
    await touch("touchEnd");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 50);
    await expect(readout(page, daily(page))).toHaveText("9 Desember: Rp 45.000");

    const m = await point(page, months(page), 4, 6);
    await page.touchscreen.tap(m.x, m.y);
    await expect(readout(page, months(page))).toHaveText("Nov 2026: Masuk Rp 5.000.000 · Keluar Rp 465.000");

    await row(page, "Makan").click();
    expect(await axe(page)).toEqual([]);

    await daily(page).focus();
    await page.keyboard.press("Home");
    await expect(daily(page)).toHaveAttribute("aria-valuetext", "1 Desember: Rp 5.000");
    await page.keyboard.press("ArrowRight");
    await expect(daily(page)).toHaveAttribute("aria-valuetext", "2 Desember: Rp 10.000");
    await page.keyboard.press("End");
    await expect(daily(page)).toHaveAttribute("aria-valuetext", "31 Desember: Rp 0");
    await page.keyboard.press("Escape");
    await expect(readout(page, daily(page))).toHaveText("Sentuh grafik untuk melihat angkanya.");
  });
});

test.describe("Category values can be read directly", () => {
  test("Select from the legend, select a slice, back to the total, long name at 320px", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-12-01,keluar,Kebutuhan rumah tgg,12500000,", "2026-12-02,keluar,Transport,4000000,", "2026-12-03,keluar,Makan,3000000,"]);
    await page.setViewportSize({ width: 320, height: 800 });
    await ready(page);
    const center = ring(page).locator("p");
    await row(page, "Kebutuhan rumah tgg").click();
    await expect(center).toHaveText("Kebutuhan rumah tggRp 12.500.00064%");
    await expect(row(page, "Kebutuhan rumah tgg")).toHaveAttribute("aria-pressed", "true");
    const boxes = await center.locator("> *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    const svg = (await page.getByRole("img", { name: /Pengeluaran per kategori/ }).boundingBox())!;
    const hole = svg.width * 0.33;
    const [cx, cy] = [svg.x + svg.width / 2, svg.y + svg.height / 2];
    for (const b of boxes) for (const x of [b.left, b.right]) expect(Math.hypot(x - cx, (b.top + b.bottom) / 2 - cy)).toBeLessThan(hole);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
    for (const r of await page.getByRole("list", { name: "Rincian pengeluaran per kategori" }).getByRole("button").all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.getByRole("img", { name: /Pengeluaran per kategori/ }).scrollIntoViewIfNeeded();
    await settle(page);
    const at = await page.locator('[data-slice="Transport"]').evaluate((p) => {
      const path = p as unknown as SVGGeometryElement; // the middle of the slice's outer arc, a bit towards the center
      const m = path.getScreenCTM()!;
      const mid = path.getPointAtLength(path.getTotalLength() * 0.29);
      return new DOMPoint(50 + (mid.x - 50) * 0.86, 50 + (mid.y - 50) * 0.86).matrixTransform(m).toJSON() as { x: number; y: number };
    });
    await page.mouse.click(at.x, at.y);
    await expect(row(page, "Transport")).toHaveAttribute("aria-pressed", "true");
    await row(page, "Transport").click();
    await expect(center).toHaveText("Total keluarRp 19.500.000");
    await row(page, "Makan").click();
    await page.keyboard.press("Escape");
    await expect(center).toContainText("Total keluar");
  });
});

/** Every phase a chart goes through, by its label. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __p: string[] }).__p = log;
    new MutationObserver((list) => {
      for (const m of list) {
        const el = m.target as HTMLElement;
        if (m.type === "attributes") log.push(`${el.getAttribute("aria-label") ?? "ring"}:${el.dataset.phase}`);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-phase"] });
  });
const phases = (page: Page) => page.evaluate(() => (window as unknown as { __p: string[] }).__p);

test.describe("Charts draw themselves once in view", () => {
  test("Below the fold: hidden until scrolled to; scrolled back or loaded again: no second time", async ({ page }) => {
    await signUp(page);
    await importRows(page, monthRows());
    await watch(page);
    await ready(page);
    await page.waitForTimeout(1000);
    const label = "Pemasukan dan pengeluaran per bulan";
    expect((await phases(page)).filter((p) => p.startsWith(label))).toEqual([]);
    await expect(months(page)).toHaveAttribute("data-phase", "hidden");
    await months(page).scrollIntoViewIfNeeded();
    await expect(months(page)).toHaveAttribute("data-phase", "still");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(200);
    await months(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const seen = await phases(page);
    expect(seen.filter((p) => p.startsWith(label))).toEqual([`${label}:enter`, `${label}:still`]);
    expect(seen.filter((p) => p === "ring:enter")).toHaveLength(1); // the all-time entries arrived later, with the same figures
    expect(seen.some((p) => p.endsWith(":change"))).toBe(false);
  });
});

test.describe("Reduced motion shows the final state", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("Nothing moves, on opening and on a month change", async ({ page }) => {
    await signUp(page);
    await importRows(page, monthRows());
    await watch(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __moved: string[] };
      w.__moved = [];
      for (const t of ["animationstart", "transitionrun"]) document.addEventListener(t, (e) => { if ((e.target as Element).closest("main")) w.__moved.push(`${t}:${(e.target as Element).getAttribute("class")}`); }, true);
      new MutationObserver((l) => { for (const m of l) w.__moved.push(`count:${(m.target as Element).getAttribute("data-now")}`); }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-now"] });
    });
    await ready(page);
    await back(page).click();
    await expect(page.getByRole("heading", { name: "Nov 2026" })).toBeVisible();
    await months(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved.filter((m) => !m.includes("rescue")))).toEqual([]);
    expect(await phases(page)).toEqual([]);
  });
});

test.describe("Months change smoothly", () => {
  test("To the previous month without a placeholder; fewer days; colors stay; selection cleared; quick taps end on September", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-12-01,keluar,Makan,300000,", "2026-12-02,keluar,Transport,100000,", "2026-11-01,keluar,Makan,50000,", "2026-11-02,keluar,Transport,90000,", "2026-09-03,keluar,Makan,7000,"]);
    await ready(page);
    const tone = (n: string) => page.locator(`[data-slice="${n}"]`).getAttribute("data-tone");
    const makan = await tone("Makan");
    await row(page, "Makan").click();
    await daily(page).focus();
    await page.keyboard.press("Home");
    await page.evaluate(() => {
      const w = window as unknown as { __shape: boolean };
      w.__shape = false;
      new MutationObserver(() => { if (document.querySelector('main [class*="shape"]')) w.__shape = true; }).observe(document.body, { subtree: true, childList: true });
    });
    await back(page).click();
    await expect(ring(page).locator("p")).toHaveText("Total keluarRp 140.000");
    await expect(readout(page, daily(page))).toHaveText("Sentuh grafik untuk melihat angkanya.");
    await expect(daily(page)).toHaveAttribute("aria-valuemax", "30");
    await expect(daily(page).locator("xpath=../div[last()]/span").last()).toHaveText("30");
    expect(await tone("Makan")).toBe(makan);
    expect(await page.evaluate(() => (window as unknown as { __shape: boolean }).__shape)).toBe(false);
    await page.getByRole("button", { name: "Bulan berikutnya" }).click();
    await page.evaluate(() => {
      const b = document.querySelector<HTMLButtonElement>('button[aria-label="Bulan sebelumnya"]')!;
      b.click(); b.click(); b.click();
    });
    await expect(page.getByRole("heading", { name: "Sep 2026" })).toBeVisible();
    await expect(ring(page).locator("p")).toHaveText("Total keluarRp 7.000");
    await expect(ring(page)).toHaveAttribute("data-phase", "still");
    await expect(page.locator("[data-now]")).toHaveCount(0);
  });
});

test.describe("Unknown months are not shown as empty", () => {
  test("Before everything is loaded: placeholders; a failed load: the error without figures, then Retry", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-06-03,keluar,Makan,7000,", "2026-12-01,keluar,Makan,300000,"]);
    let mode: "slow" | "fail" | "ok" = "slow";
    await page.route("**/api/entries?**", async (r) => {
      const from = new URL(r.request().url()).searchParams.get("from");
      if (from === "2026-07-01" || mode === "ok") return r.continue();
      if (from === null) return; // the all-time load never answers
      if (mode === "fail") return r.fulfill({ status: 500, body: "{}" });
      await later(2000);
      await r.continue().catch(() => undefined);
    });
    await page.goto("/ringkasan");
    await expect(ring(page)).toBeVisible();
    for (let i = 0; i < 6; i++) await back(page).click();
    await expect(page.getByRole("heading", { name: "Jun 2026" })).toBeVisible();
    await expect(page.locator('main [class*="shape"]').first()).toBeVisible();
    await expect(page.getByText(/Belum ada/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Bulan ini dalam angka" })).toHaveCount(0);
    await expect(ring(page).locator("p")).toHaveText("Total keluarRp 7.000");
    mode = "fail";
    await back(page).click();
    await expect(page.locator("main [role=alert]")).toContainText("Belum bisa memuat ringkasan.");
    await expect(page.getByRole("heading", { name: "Bulan ini dalam angka" })).toHaveCount(0);
    await expect(page.getByText(/Belum ada/)).toHaveCount(0);
    mode = "ok";
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect(page.getByText("Belum ada catatan di bulan ini.", { exact: false })).toBeVisible(); // now it is known: May is empty
  });
});

test.describe("A month without expenses has its own message", () => {
  test("Only income: one message, no daily chart, the six-month chart stays; axe passes", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-12-01,masuk,Gaji,5000000,"]);
    await ready(page);
    await expect(page.getByText("Belum ada pengeluaran di bulan ini.")).toHaveCount(1);
    await expect(daily(page)).toHaveCount(0);
    await expect(months(page)).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
});

test.describe("Bars have a scale and labels", () => {
  test("Highest amount, same height at every width, visible small amounts, no overlap or sideways scroll; numbers without the chart", async ({ page }) => {
    await signUp(page);
    await importRows(page, ["2026-12-01,masuk,Gaji,12500000,", "2026-12-02,keluar,Makan,12500000,", "2026-12-03,keluar,Makan,1000,"]);
    const heights: number[] = [];
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await ready(page);
      await daily(page).scrollIntoViewIfNeeded();
      await expect(daily(page)).toHaveAttribute("data-phase", "still");
      heights.push((await daily(page).boundingBox())!.height);
      await expect(daily(page).locator("xpath=preceding-sibling::p[1]")).toHaveText("Tertinggi Rp 12.500.000");
      const bars = await daily(page).locator("svg").evaluate((svg) => {
        const bottom = svg.getBoundingClientRect().bottom;
        return [...svg.querySelectorAll("rect")].map((r) => ({ up: bottom - r.getBoundingClientRect().top, shown: getComputedStyle(r).opacity === "1", stroke: getComputedStyle(r).strokeWidth }));
      });
      expect(bars[2].up).toBeGreaterThanOrEqual(2);
      expect(bars.map((b) => b.shown).filter(Boolean)).toHaveLength(2);
      expect(bars[1].stroke).toBe("1.5px");
      const ticks = await daily(page).locator("xpath=../div[last()]/span").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
      for (let i = 1; i < ticks.length; i++) expect(ticks[i].left).toBeGreaterThan(ticks[i - 1].right);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Amounts stay whole: each summary amount is on one line.
      const lines = await page.locator('section[aria-labelledby="cards-h"] [class*="count"]').evaluateAll((els) => els.map((e) => e.getClientRects().length));
      expect(lines).toEqual([1, 1, 1]);
    }
    expect(new Set(heights).size).toBe(1);
    await page.getByText("Lihat angka per hari").click();
    await expect(page.getByRole("list", { name: "Pengeluaran per hari" }).getByRole("listitem")).toHaveText(["Tanggal 2Rp 12.500.000", "Tanggal 3Rp 1.000"]);
  });
});

test.describe("Charts stay light and smooth", () => {
  test("Other screens download no chart code", async ({ page }) => {
    await signUp(page);
    const chart: string[] = [];
    let path = "";
    page.on("response", async (r) => {
      if (!r.url().includes("/_next/static/") || !r.url().endsWith(".js")) return;
      const text = await r.text().catch(() => "");
      if (text.includes("Sentuh grafik")) chart.push(path);
    });
    for (path of ["/", "/riwayat", "/langganan", "/profil", "/ringkasan"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(new Set(chart)).toEqual(new Set(["/ringkasan"]));
  });
});
