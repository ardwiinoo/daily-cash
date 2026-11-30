import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";

// Hanya data sintetis. Basis data uji sekali pakai dibuat oleh tests/e2e/run.mjs.

/** Zona waktu dan bahasa tetap untuk semua konteks: hasil tes tidak bergantung pada mesin (CI berjalan di UTC). */
const TZ = process.env.E2E_TZ === "UTC" ? "UTC" : "Asia/Jakarta"; // UTC hanya untuk memeriksa ketahanan (mis. runner CI)
const TZ_OFFSET_H = TZ === "UTC" ? 0 : 7;
export const ctxDefaults = { timezoneId: TZ, locale: "id-ID" } as const;

export const b64u = (b: Buffer) => b.toString("base64url");

export async function dbQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: process.env.E2E_MIGRATE_URL });
  await c.connect();
  try {
    return (await c.query<T>(sql, params)).rows;
  } finally {
    await c.end();
  }
}

export async function makeInvite(): Promise<string> {
  const token = b64u(randomBytes(32));
  await dbQuery("INSERT INTO invites (token_hash, expires_at) VALUES ($1, now() + interval '7 days')", [createHash("sha256").update(token, "utf8").digest()]);
  return token;
}

/** Mengumpulkan kesalahan konsol, galat halaman, pelanggaran CSP, dan dialog bawaan peramban (dilarang). */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  // Diagnosis: sebutkan URL respons galat (konsol Chromium hanya menulis "Failed to load resource").
  if (process.env.DEBUG_HTTP) page.on("response", (r) => r.status() >= 400 && console.log("HTTP", r.status(), r.request().method(), r.url()));
  page.on("dialog", (d) => {
    problems.push(`dialog bawaan peramban: ${d.type()} ${d.message()}`);
    void d.dismiss();
  });
  page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return problems;
}

export async function registerFlow(page: Page, invite: string): Promise<string[]> {
  await page.goto(`/daftar?i=${invite}`);
  await expect(page.getByRole("heading", { name: "Buat akun" })).toBeVisible();
  await page.getByRole("button", { name: "Buat 12 kata saya" }).click();
  await expect(page.getByTestId("phrase")).toBeVisible();
  const phrase = (await page.locator('[data-testid="phrase"] .dc-mono').allTextContents()).map((s) => s.trim());
  expect(phrase).toHaveLength(12);
  await expect(page.getByRole("button", { name: "Lanjut ke uji ulang" })).toBeDisabled();
  await page.getByLabel("Saya sudah menyimpan 12 kata ini").check();
  await page.getByRole("button", { name: "Lanjut ke uji ulang" }).click();
  const inputs = page.locator('input[data-testid^="retest-"]');
  await expect(inputs).toHaveCount(3);
  await inputs.nth(0).fill("salah");
  await inputs.nth(1).fill("salah");
  await inputs.nth(2).fill("salah");
  await page.getByRole("button", { name: "Buat akun" }).click();
  await expect(page.locator("p.dc-error")).toContainText("belum cocok");
  for (let i = 0; i < 3; i++) {
    const tid = await inputs.nth(i).getAttribute("data-testid");
    await inputs.nth(i).fill(phrase[Number(tid!.split("-")[1]) - 1]);
  }
  await page.getByRole("button", { name: "Buat akun" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("greeting")).toBeVisible();
  return phrase;
}

export async function pastePhrase(page: Page, phrase: string[]) {
  await page.getByTestId("word-1").focus();
  await page.evaluate((text) => {
    const el = document.querySelector('[data-testid="word-1"]')!;
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, phrase.join(" "));
}

let ipSeq = 20;
/** Konteks baru dengan alamat klien unik (pembatas laju per IP tidak saling mengganggu antar tes). */
export async function newContext(browser: Browser): Promise<BrowserContext> {
  ipSeq++;
  return browser.newContext({ ...ctxDefaults, extraHTTPHeaders: { "x-forwarded-for": `10.20.${Math.floor(ipSeq / 250)}.${ipSeq % 250}` } });
}

export type Session = { ctx: BrowserContext; page: Page; phrase: string[]; problems: string[] };

/** Daftar akun baru lewat UI dan kembalikan halaman yang sudah masuk. */
export async function freshUser(browser: Browser): Promise<Session> {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const problems = watch(page);
  const phrase = await registerFlow(page, await makeInvite());
  return { ctx, page, phrase, problems };
}

export async function loginWithPhrase(browser: Browser, phrase: string[]): Promise<Session> {
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const problems = watch(page);
  await page.goto("/masuk");
  await pastePhrase(page, phrase);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("greeting")).toBeVisible();
  return { ctx, page, phrase, problems };
}

export async function userIdOf(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open("kas-keystore", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const g = open.result.transaction("keys").objectStore("keys").get("account");
          g.onsuccess = () => resolve(g.result.userId);
        };
      }),
  );
}

export const countEntries = async (userId: string) => Number((await dbQuery("SELECT count(*)::int n FROM entries WHERE user_id=$1", [userId]))[0].n);

/** Jalankan aksi dan tunggu PUT /api/vault selesai (preferensi/pengaturan tersimpan di server). */
export async function afterVaultSaved(page: Page, action: () => Promise<unknown>) {
  const done = page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT" && r.ok());
  await action();
  await done;
}

export async function keys(page: Page, seq: string[]) {
  for (const k of seq) await page.getByTestId(`key-${k}`).click();
}

export type Quick = { cat: string; amount: string[]; note?: string; type?: "in" | "out"; date?: string };
/** Catat satu transaksi lewat UI Catat dan tunggu toast Tersimpan. */
export async function quickAdd(page: Page, q: Quick) {
  if (q.type === "in") await page.getByTestId("type-in").click();
  else await page.getByTestId("type-out").click();
  await keys(page, q.amount);
  await page.getByTestId(`cat-${q.cat}`).click();
  if (q.note) await page.getByTestId("note").fill(q.note);
  if (q.date) await page.getByTestId("date-input").fill(q.date);
  await page.getByTestId("save").click();
  await expect(page.locator(".dc-toast")).toContainText("Tersimpan");
  await expect(page.getByTestId("amount")).toHaveText("Rp 0");
}

export const toastAction = (page: Page) => page.locator(".dc-toast-action");

/** Instan untuk waktu dinding Asia/Jakarta (UTC+7), tidak bergantung pada zona waktu mesin pengujian. */
export const at = (y: number, m: number, d: number, hour = 12, min = 0) => new Date(Date.UTC(y, m - 1, d, hour - TZ_OFFSET_H, min, 0));

/**
 * Membekukan jam peramban pada instan tertentu, sejak awal SETIAP dokumen (skrip init) dan juga halaman yang
 * sedang terbuka. Pengganti page.clock.setFixedTime: di Linux/CI sesekali ada dokumen yang sempat membaca
 * jam 0 (1970-01-01) sebelum jam palsu aktif, sehingga aplikasi meminta bulan 1970 dan server menjawab 400.
 */
export async function fixClock(page: Page, when: Date) {
  const t = when.getTime();
  const install = (now: number) => {
    const Real = Date;
    class Fixed extends Real {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(now);
        // @ts-expect-error: spread ke konstruktor Date
        else super(...a);
      }
      static now() {
        return now;
      }
    }
    (globalThis as { Date: DateConstructor }).Date = Fixed as unknown as DateConstructor;
  };
  await page.addInitScript(install, t);
  await page.evaluate(install, t);
}

/** Tanggal (YYYY-MM-DD) di Asia/Jakarta, digeser offsetDays hari dari sekarang. */
export const jktDate = (offsetDays = 0) => new Date(Date.now() + TZ_OFFSET_H * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** Bagian di bawah layar dimuat saat mendekati area tampil: gulir ke tempatnya dulu (slot: daily, paired, reminder). */
export async function revealLazy(page: Page, ...slots: string[]) {
  for (const s of slots) await page.locator(`[data-lazy-slot="${s}"]`).scrollIntoViewIfNeeded();
}
