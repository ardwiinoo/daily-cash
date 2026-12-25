import { expect, test, type Page } from "@playwright/test";
import { axe, fillAccount, NOW, record, settle, signIn, signUp, spoofIp } from "./helpers";

const SCREENS = [["/", "Catat"], ["/ringkasan", "Ringkasan"], ["/riwayat", "Riwayat"], ["/langganan", "Langganan"], ["/profil", "Profil"]] as const;
const skeleton = (page: Page) => page.locator('main[aria-busy="true"]');
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name });
const title = (page: Page, name: string) => page.locator("h1", { hasText: name });
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const boxes = (page: Page) =>
  page.evaluate(() => {
    const at = (s: string) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return [r.top, r.left, r.height].map(Math.round);
    };
    return { title: at("h1"), bar: at("nav") };
  });

test.describe("The frame is visible at once", () => {
  test("Frame arrives without scripts, on the app's background, and signed-out visitors are still redirected", async ({ page, browser }) => {
    await signUp(page);
    const device = await browser.newContext({ baseURL: "http://127.0.0.1:3003", javaScriptEnabled: false, storageState: await page.context().storageState() });
    const bare = await device.newPage();
    await spoofIp(bare);
    for (const [path, name] of SCREENS) {
      await bare.goto(path);
      await expect(bare.getByRole("navigation").getByRole("link")).toHaveCount(5);
      await expect(skeleton(bare)).toBeVisible();
      await expect(title(bare, name)).toHaveCount(1);
      expect(await bare.locator('main [class*="shape"]').first().isVisible()).toBe(true);
    }
    // The first frame waits for a stylesheet in the head, and that stylesheet paints the background.
    const html = await (await bare.request.get("/")).text();
    expect(html.indexOf('rel="stylesheet"')).toBeGreaterThan(0);
    expect(html.indexOf('rel="stylesheet"')).toBeLessThan(html.indexOf("<body"));
    expect(await bare.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(251, 248, 243)");
    await device.clearCookies();
    const r = await device.request.get("/riwayat", { maxRedirects: 0 });
    expect(r.status()).toBe(307);
    expect(r.headers().location).toBe("/masuk");
    await device.close();
  });

  test("No preparing text; axe passes on every skeleton; Reload keeps things in place", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page);
    await fillAccount(page);
    let slow = true;
    await page.route("**/api/vault", async (r) => {
      if (slow) await later(3000);
      await r.continue().catch(() => undefined);
    });
    for (const [path, name] of SCREENS) {
      await page.goto(path);
      await expect(skeleton(page)).toBeVisible();
      await expect(page.getByText(/menyiapkan|^Memuat/)).toHaveCount(0);
      const before = await boxes(page);
      const pad = path === "/" ? await page.locator('[data-skeleton="numpad"]').boundingBox() : null;
      expect(await axe(page), name).toEqual([]);
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("nav") !== null), name).toBe(true);
      await expect(skeleton(page)).toHaveCount(0);
      await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
      await expect(page.getByText("1", { exact: true }).last()).toBeAttached();
      await settle(page);
      const after = await boxes(page);
      for (const k of ["title", "bar"] as const) before[k].forEach((v, i) => expect(Math.abs(v - after[k][i]), `${name} ${k} ${before[k]} ${after[k]}`).toBeLessThanOrEqual(1));
      if (pad) expect(Math.abs(pad.y - (await page.getByRole("group", { name: "Papan angka" }).boundingBox())!.y)).toBeLessThanOrEqual(1);
    }
    slow = false;
  });
});

test.describe("Skeletons hold the place of the content", () => {
  test("Data arrives after the screen: placeholders, and no empty message before the data is known", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await page.route("**/api/entries?**", async (r) => {
      await later(2000);
      await r.continue().catch(() => undefined);
    });
    for (const [path, done] of [["/riwayat", "main section li button"], ["/ringkasan", 'main svg[role="img"]'], ["/langganan", "#g-overdue"]] as const) {
      await page.goto(path);
      await expect(page.locator('main:not([aria-busy]) [aria-busy="true"] [class*="shape"]').first()).toBeVisible();
      await expect(page.getByText(/Belum ada/)).toHaveCount(0);
      await expect(page.locator(done).first()).toBeVisible();
      await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
    }
  });
});

test.describe("Skeletons always end", () => {
  for (const [path, text] of [["/riwayat", "Belum bisa memuat riwayat."], ["/ringkasan", "Belum bisa memuat ringkasan."], ["/langganan", "Belum bisa memuat status tagihan."]] as const) {
    test(`Data never answers on ${path}: an error in time, then Retry shows the data without a reload`, async ({ page }) => {
      await signUp(page);
      await fillAccount(page);
      await page.route("**/api/entries?**", () => undefined);
      const t0 = Date.now();
      await page.goto(path);
      await expect(page.locator("main [role=alert]")).toContainText(text, { timeout: 20_000 });
      expect(Date.now() - t0).toBeLessThan(20_000);
      await expect(page.locator('main [class*="shape"]')).toHaveCount(0);
      await expect(page.getByText(/Belum ada catatan/)).toHaveCount(0); // empty is never confused with failure
      expect(await axe(page)).toEqual([]);
      await page.unroute("**/api/entries?**");
      await page.evaluate(() => void ((window as unknown as { same: boolean }).same = true));
      await page.getByRole("button", { name: "Coba lagi" }).click();
      const good = path === "/riwayat" ? "main section li button" : path === "/ringkasan" ? 'main svg[role="img"]' : "#g-overdue";
      await expect(page.locator(good).first()).toBeVisible();
      await expect(page.locator("main [role=alert]")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
    });
  }
});

type Seen = { props: string[]; ms: number; delay: number; tag: string };
/** Records every animation that starts inside the content (not the skeleton pulse or the rescue link). */
const recordMotion = (page: Page) =>
  page.addInitScript(() => {
    const log: Seen[] = [];
    (window as unknown as { __a: Seen[] }).__a = log;
    type Seen = { props: string[]; ms: number; delay: number; tag: string };
    document.addEventListener("animationstart", (e) => {
      if (/pulse|rescue/.test(e.animationName)) return;
      const el = e.target as Element;
      for (const a of el.getAnimations()) {
        const t = a.effect!.getComputedTiming();
        const props = (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k));
        log.push({ props: [...new Set(props)], ms: Number(t.duration), delay: Number(t.delay), tag: el.tagName });
      }
    }, true);
  });
const motion = (page: Page) => page.evaluate(() => (window as unknown as { __a: Seen[] }).__a);

test.describe("Content enters softly", () => {
  test("Only cheap properties and short times; a long list is staggered for six items; later changes do not replay it", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await recordMotion(page);
    await page.goto("/riwayat");
    await expect(page.locator("main section li button")).toHaveCount(30);
    await page.waitForTimeout(800);
    const seen = await motion(page);
    expect(seen.length).toBeGreaterThan(5);
    for (const a of seen) {
      expect(a.props.every((p) => p === "opacity" || p === "transform"), a.props.join()).toBe(true);
      expect(a.ms).toBeGreaterThanOrEqual(150);
      expect(a.ms).toBeLessThanOrEqual(250);
    }
    const days = seen.filter((a) => a.tag === "SECTION").map((a) => a.delay);
    expect(days).toHaveLength(12);
    expect(days.slice(0, 6)).toEqual([0, 40, 80, 120, 160, 200]);
    expect(Math.max(...days.slice(6))).toBeLessThanOrEqual(200);

    const count = seen.length;
    await page.getByRole("button", { name: /catatan 24/ }).click();
    const d = page.getByRole("dialog", { name: "Ubah catatan" });
    await d.getByLabel("Nominal (Rp)").fill("24500");
    await d.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("button", { name: /24\.500/ })).toBeVisible();
    await page.waitForTimeout(500);
    const after = (await motion(page)).slice(count).filter((a) => a.tag === "SECTION" || a.tag === "LI");
    expect(after).toEqual([]);
  });
});

test.describe("Changing screens responds at once", () => {
  test("Slow server: every tab shows its own skeleton quickly and is marked as current", async ({ page }) => {
    test.setTimeout(90_000);
    await signUp(page);
    await page.goto("/");
    await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
    await page.waitForTimeout(1500); // the tabs' skeletons are prefetched
    await page.route("**/*_rsc=*", async (r) => {
      await later(2000);
      await r.continue().catch(() => undefined);
    });
    for (const name of ["Riwayat", "Ringkasan", "Profil", "Langganan", "Catat"]) {
      const ms = await tab(page, name).evaluate(
        (el, want) =>
          new Promise<number>((res) => {
            const t0 = performance.now();
            (el as HTMLElement).click();
            const look = () => (document.querySelector("h1")?.textContent?.includes(want) && el.getAttribute("aria-current") === "page" ? res(performance.now() - t0) : performance.now() - t0 > 3000 ? res(9999) : requestAnimationFrame(look));
            look();
          }),
        name,
      );
      expect(ms, name).toBeLessThan(300);
      await expect(skeleton(page)).toBeVisible();
      await expect(skeleton(page)).toHaveCount(0);
    }
  });

  test("Quick taps: the last tab wins", async ({ page }) => {
    await signUp(page);
    await tab(page, "Ringkasan").click();
    await tab(page, "Riwayat").click();
    await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/\/riwayat$/);
    await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
  });

  test("From sign-in into the app: never a blank screen", async ({ page }) => {
    const words = await signUp(page);
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.waitForURL(/masuk/);
    await page.addInitScript(() => {
      const w = window as unknown as { __blank: number };
      w.__blank = 0;
      addEventListener("DOMContentLoaded", () => {
        const look = () => {
          if (!document.querySelector("main")) w.__blank++;
          requestAnimationFrame(look);
        };
        look();
      });
    });
    await signIn(page, words);
    expect(await page.evaluate(() => (window as unknown as { __blank: number }).__blank)).toBe(0);
  });
});

test.describe("No motion when the person prefers less", () => {
  test("Reduced motion: nothing runs on skeletons, after opening, after a tab change, or in the guide", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signUp(page);
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => !/rescue/.test((a as CSSAnimation).animationName ?? "")).length);
    await recordMotion(page);
    await page.route("**/api/vault", async (r) => {
      await later(1000);
      await r.continue().catch(() => undefined);
    });
    await page.goto("/");
    await expect(skeleton(page)).toBeVisible();
    expect(await running()).toBe(0);
    await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
    expect(await running()).toBe(0);
    await tab(page, "Riwayat").click();
    await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
    expect(await running()).toBe(0);
    await tab(page, "Profil").click();
    await page.getByRole("button", { name: "Lihat panduan" }).click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    expect(await running()).toBe(0);
    expect(await motion(page)).toEqual([]);
  });
});

test.describe("Empty screens invite one action", () => {
  test("Riwayat, Ringkasan, and Langganan: one drawing, one action, and it works", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    for (const [path, text, action] of [["/riwayat", "Belum ada catatan di bulan ini.", "Catat sekarang"], ["/ringkasan", "Belum ada catatan di bulan ini.", "Catat sekarang"], ["/langganan", "Belum ada langganan", "Tambah langganan"]] as const) {
      await page.goto(path);
      const box = page.locator('section[class*="empty"]');
      await expect(box).toContainText(text);
      await expect(box.locator('svg[aria-hidden="true"]')).toHaveCount(1);
      await expect(box.locator("a, button")).toHaveText([action]);
      await expect(page.locator("main").locator("a, button").filter({ hasText: action })).toHaveCount(1);
      expect(await axe(page)).toEqual([]);
      await box.locator("a, button").click();
      if (action === "Catat sekarang") await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
      else await expect(page.getByRole("dialog", { name: "Tambah langganan" })).toBeVisible();
    }
  });
});

test.describe("Catat welcomes the first entry", () => {
  const invitation = (page: Page) => page.getByText("Belum ada catatan bulan ini. Mulai dari satu pengeluaran hari ini ya.");

  test("No entries this month: an invitation below Simpan that does not move the form, and is gone after saving", async ({ page }) => {
    await signUp(page);
    let hold = true;
    await page.route("**/api/entries?**", async (r) => {
      while (hold) await later(50);
      await r.continue().catch(() => undefined);
    });
    await page.goto("/");
    const pad = page.getByRole("group", { name: "Papan angka" });
    await expect(pad).toBeVisible();
    await page.waitForTimeout(600);
    const before = await pad.boundingBox();
    hold = false;
    await expect(invitation(page)).toBeVisible();
    expect(await pad.boundingBox()).toEqual(before);
    expect((await invitation(page).boundingBox())!.y).toBeGreaterThan((await page.getByRole("button", { name: "Simpan", exact: true }).boundingBox())!.y);
    await page.getByRole("button", { name: "Lihat panduan" }).click();
    await expect(page.getByText("Langkah 1 dari 4")).toBeVisible();
    await page.keyboard.press("Escape");
    await record(page, { amount: "5000" });
    await expect(invitation(page)).toHaveCount(0);
  });

  test("Not known: no invitation when the entries cannot be loaded", async ({ page }) => {
    await signUp(page);
    const asked = page.waitForRequest("**/api/entries?**");
    await page.route("**/api/entries?**", (r) => r.abort());
    await page.goto("/");
    await asked;
    await page.waitForTimeout(500);
    await expect(invitation(page)).toHaveCount(0);
  });
});
