import AxeBuilder from "@axe-core/playwright";
import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { e2eAdminUrl } from "./global-setup";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
export const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
export const axe = async (page: Page) => {
  await settle(page);
  return (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
};

const randomIp = () => `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
export const spoofIp = (page: Page) => page.context().setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });

export async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: e2eAdminUrl() });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export async function addInvite(grants = false): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await db((c) => c.query("insert into invites (token_hash, expires_at, grants_owner) values ($1, now() + interval '7 days', $2)", [hash, grants]));
  return token;
}

/** Sign-up and sign-in both open Catat with its form ready. */
export async function landOnCatat(page: Page) {
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
}

/** Signs up through the screens and returns the recovery words; ends on /profil. */
export async function signUp(page: Page, invite = ""): Promise<string[]> {
  await spoofIp(page);
  await page.goto("/daftar");
  await page.getByLabel("Kode undangan").fill(invite || (await addInvite()));
  await page.getByRole("button", { name: "Lanjut" }).click();
  const list = page.getByRole("list", { name: "Frasa pemulihan" });
  await expect(list).toBeVisible();
  const words = (await list.getByRole("listitem").allTextContents()).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim());
  await page.getByRole("button", { name: "Sudah kutulis" }).click();
  const labels = await page.locator("label", { hasText: /^Kata ke-\d+$/ }).allTextContents();
  for (const l of labels) await page.getByLabel(l, { exact: true }).fill(words[Number(l.replace("Kata ke-", "")) - 1]);
  await page.getByRole("button", { name: "Buat akun" }).click();
  await landOnCatat(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await page.waitForURL("**/profil");
  await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();
  return words;
}

export async function signIn(page: Page, words: string[]) {
  await spoofIp(page);
  await page.goto("/masuk");
  await page.getByLabel("Frasa pemulihan").fill(words.join(" "));
  await page.getByRole("button", { name: "Masuk" }).click();
  await landOnCatat(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await page.waitForURL("**/profil");
}

export const newDevice = (browser: Browser) => browser.newContext({ baseURL: "http://127.0.0.1:3003", timezoneId: "Asia/Jakarta", locale: "id-ID" });

/** Opens Catat and waits until the app has finished loading its vault. */
export async function openCatat(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Papan angka" })).toBeVisible();
}

export async function typeAmount(page: Page, digits: string) {
  const pad = page.getByRole("group", { name: "Papan angka" });
  for (const d of digits) await pad.getByRole("button", { name: d, exact: true }).click();
}

export async function record(page: Page, o: { amount: string; category?: string; note?: string; type?: "Keluar" | "Masuk"; day?: "Hari ini" | "Kemarin" }) {
  if (o.type) await page.getByRole("group", { name: "Jenis catatan" }).getByRole("button", { name: o.type, exact: true }).click();
  if (o.category) await page.getByRole("group", { name: "Kategori" }).getByRole("button", { name: o.category, exact: true }).click();
  if (o.day) await page.getByRole("group", { name: "Tanggal" }).getByRole("button", { name: o.day, exact: true }).click();
  if (o.note !== undefined) await page.getByLabel("Catatan (boleh kosong)").fill(o.note);
  await typeAmount(page, o.amount);
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Tersimpan.");
}

