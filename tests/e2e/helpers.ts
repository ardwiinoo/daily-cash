import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";

// Hanya data sintetis. Basis data uji sekali pakai dibuat oleh tests/e2e/run.mjs.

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
  return browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.20.${Math.floor(ipSeq / 250)}.${ipSeq % 250}` } });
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
