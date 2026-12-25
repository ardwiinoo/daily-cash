import { expect, test, type Page } from "@playwright/test";
import { addInvite, axe, db, landOnCatat, newDevice, register, signIn, signUp, skipGuide, spoofIp, typeAmount } from "./helpers";

const stuck = (page: Page) => page.getByRole("heading", { name: "Belum bisa dibuka" });
const KEY_TEXT = "Kunci di perangkat ini tidak ada. Masuk lagi dengan frasamu ya.";

const drop = (page: Page, name: string) =>
  page.evaluate((n) => new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(n);
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
  }), name);

/** Address changes (soft or full) and document loads. Next's own replaceState on the same address is not a navigation. */
function countNavigations(page: Page): () => number {
  let changes = 0;
  let loads = 0;
  let last = "";
  page.on("framenavigated", (f) => {
    if (f !== page.mainFrame()) return;
    const path = new URL(f.url()).pathname;
    if (path !== last) changes++;
    last = path;
  });
  page.on("request", (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && loads++);
  return () => Math.max(changes, loads);
}

test.describe("New account opens to a working form", () => {
  test("From invite to first form, then sign-in on another device", async ({ page, browser }) => {
    const invite = await addInvite();
    const words = await register(page, invite); // asserts "/" and the number pad on the way
    const version = await db((c) => c.query("select v.version from vault v join invites i on i.used_by = v.user_id where i.token_hash = encode(sha256($1::bytea), 'hex')", [invite]));
    expect(version.rows).toEqual([{ version: 1 }]);
    await skipGuide(page);
    const device = await newDevice(browser);
    await signIn(await device.newPage(), words);
    await device.close();
  });

  test("A signed-in person who opens /masuk or /daftar gets Catat", async ({ page }) => {
    await signUp(page);
    for (const path of ["/masuk", "/daftar"]) {
      await page.goto(path);
      await landOnCatat(page);
    }
  });
});

test.describe("Leftovers of earlier versions do not block the app", () => {
  test("v2 queue on the device: the form appears and the v2 records remain", async ({ page }) => {
    await page.goto("/masuk");
    await page.evaluate(() => new Promise<void>((res, rej) => {
      const r = indexedDB.open("kas-queue", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("ops", { keyPath: "entryId" }).put({ entryId: "lama", kind: "delete", seq: 1 });
      r.onsuccess = () => (r.result.close(), res());
      r.onerror = () => rej(r.error);
    }));
    await signUp(page);
    await page.goto("/");
    await landOnCatat(page);
    const left = await page.evaluate(() => new Promise<number>((res) => {
      const r = indexedDB.open("kas-queue");
      r.onsuccess = () => {
        const g = r.result.transaction("ops").objectStore("ops").count();
        g.onsuccess = () => res(g.result);
      };
    }));
    expect(left).toBe(1);
  });

  test("Pending v3 entry survives the update: sent once and shown in Riwayat", async ({ page }) => {
    await signUp(page);
    await page.goto("/");
    await landOnCatat(page);
    // Record while entries cannot be sent, then put the device back into the shape the earlier release left.
    await page.route("**/api/entries/**", (r) => r.abort());
    await typeAmount(page, "7000");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByText("Tersimpan", { exact: false }).first()).toBeVisible();
    // A same-origin address without the app, so nothing else touches the storage meanwhile.
    await page.goto("/icons/icon-192.png");
    const count = await page.evaluate(async () => {
      const open = (name: string, make: boolean) => new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open(name, 1);
        if (make) r.onupgradeneeded = () => {
          r.result.createObjectStore("ops", { keyPath: "id" });
          r.result.createObjectStore("meta");
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const read = <T,>(q: IDBRequest<T>) => new Promise<T>((res) => (q.onsuccess = () => res(q.result)));
      const now = await open("kas-outbox", false);
      const ops = await read(now.transaction("ops").objectStore("ops").getAll());
      const owner = await read(now.transaction("meta").objectStore("meta").get("owner"));
      now.close();
      const old = await open("kas-queue", true);
      const t = old.transaction(["ops", "meta"], "readwrite");
      ops.forEach((o) => t.objectStore("ops").put(o));
      t.objectStore("meta").put(owner, "owner");
      await new Promise((res) => (t.oncomplete = res));
      old.close();
      return ops.length;
    });
    expect(count).toBe(1);
    await drop(page, "kas-outbox");
    await page.unroute("**/api/entries/**");
    const puts: string[] = [];
    page.on("request", (r) => r.method() === "PUT" && r.url().includes("/api/entries/") && puts.push(r.url()));
    await page.goto("/riwayat");
    await expect(page.locator("main")).toContainText("7.000");
    await expect.poll(() => puts.length).toBe(1);
    await page.reload();
    await expect(page.locator("main")).toContainText("7.000");
    expect(puts).toHaveLength(1);
  });
});

test.describe("Session without a key returns to sign-in", () => {
  test("Key was removed: sign-in form with an explanation after at most 3 navigations", async ({ page }) => {
    const words = await signUp(page);
    await drop(page, "kas-keys");
    const navigations = countNavigations(page);
    await page.goto("/");
    await expect(page.getByText(KEY_TEXT)).toBeVisible();
    await page.waitForTimeout(1500); // a loop would keep going
    expect(navigations()).toBeLessThanOrEqual(3);
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Frasa pemulihan").fill(words.join(" "));
    await page.getByRole("button", { name: "Masuk" }).click();
    await landOnCatat(page);
  });

  test("Signed out while the server cannot be reached: the form is usable later", async ({ page }) => {
    const words = await signUp(page);
    await page.route("**/api/auth/logout", (r) => r.abort());
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await expect(stuck(page)).toBeVisible();
    await expect(page.getByText("Kode: sesi")).toBeVisible();
    await page.unroute("**/api/auth/logout");
    await page.goto("/");
    await expect(page.getByText(KEY_TEXT)).toBeVisible();
    await signIn(page, words);
  });
});

test.describe("Loading never hangs", () => {
  test("Server never answers: error screen in time, and Coba lagi opens the form", async ({ page }) => {
    await signUp(page);
    await page.goto("/");
    await landOnCatat(page);
    await drop(page, "kas-outbox");
    await page.route("**/api/vault", () => undefined);
    const t0 = Date.now();
    await page.goto("/");
    await expect(stuck(page)).toBeVisible({ timeout: 20_000 });
    expect(Date.now() - t0).toBeLessThan(20_000);
    await expect(page.getByText("Kode: pengaturan")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.unroute("**/api/vault");
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await landOnCatat(page);
  });

  test("The code loaded on demand cannot be fetched: error screen", async ({ page }) => {
    await signUp(page);
    const first = new Set<string>();
    await page.route("**/_next/static/chunks/*.js", async (r) => {
      // Let through what the page itself names; block what the app asks for later.
      if (first.has(new URL(r.request().url()).pathname)) return r.continue();
      return r.abort();
    });
    const html = await (await page.request.get("/")).text();
    for (const m of html.matchAll(/\/_next\/static\/chunks\/[^"\\]+\.js/g)) first.add(m[0]);
    for (const m of html.matchAll(/static\/chunks\/[^"\\]+\.js/g)) first.add(`/_next/${m[0]}`);
    await page.goto("/");
    await expect(stuck(page)).toBeVisible();
    await expect(page.getByText("Kode: kode")).toBeVisible();
  });

  test("App code does not run: a Coba lagi link appears without scripts", async ({ page, browser }) => {
    await signUp(page);
    const device = await browser.newContext({ baseURL: "http://127.0.0.1:3003", javaScriptEnabled: false, storageState: await page.context().storageState() });
    const bare = await device.newPage();
    await spoofIp(bare);
    await bare.goto("/");
    const link = bare.getByRole("link", { name: "Coba lagi" });
    await expect(link).toBeHidden();
    await expect(link).toBeVisible({ timeout: 20_000 });
    await device.close();
  });
});

test.describe("Unreadable data offers a way out", () => {
  test("Sign out from the error screen; with an entry waiting it asks first", async ({ page }) => {
    const words = await signUp(page);
    await page.goto("/");
    await landOnCatat(page);
    await page.route("**/api/entries/**", (r) => r.abort());
    await typeAmount(page, "7000");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText("1 catatan menunggu terkirim.")).toBeVisible();
    // One changed byte: the settings cannot be opened with this key.
    const uid = await page.evaluate(async () => (await (await fetch("/api/auth/session")).json()).user_id as string);
    const turn = (by: number) => db((c) => c.query("update vault set blob = set_byte(blob, 20, (get_byte(blob, 20) + $2::int) % 256) where user_id = $1", [uid, by]));
    await turn(1);
    await page.goto("/");
    await expect(stuck(page)).toBeVisible();
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await expect(page.locator("main").getByText("1 catatan belum terkirim", { exact: false })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Tidak jadi" }).click();
    expect(await page.evaluate(async () => (await fetch("/api/auth/session")).ok)).toBe(true);
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.getByRole("button", { name: "Tetap keluar" }).click();
    await page.waitForURL("**/masuk**");
    await expect(page.getByLabel("Frasa pemulihan")).toBeVisible();
    expect((await page.request.get("/api/vault")).status()).toBe(401);
    // Nothing was changed on the server: with the settings repaired, the same phrase opens the account.
    await turn(255);
    await page.unroute("**/api/entries/**");
    await signIn(page, words);
  });
});
