import AxeBuilder from "@axe-core/playwright";
import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import { e2eAdminUrl } from "./global-setup";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
/** Waits until no animation has been running for a moment. Skeleton pulses (endless) and the rescue link (waits 18 s) do not count. */
export const settle = (page: Page) =>
  page.evaluate(async () => {
    const running = () => document.getAnimations().filter((a) => a.playState !== "finished" && a.effect?.getComputedTiming().iterations !== Infinity && Number(a.effect?.getComputedTiming().delay) < 1000);
    for (let quiet = 0; quiet < 3; ) {
      const now = running();
      quiet = now.length === 0 ? quiet + 1 : 0;
      await Promise.all(now.map((a) => a.finished.catch(() => undefined)));
      await new Promise((r) => setTimeout(r, 40));
    }
  });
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
  await expect(numpad(page)).toBeVisible();
}

/** The number pad, also while the guide covers it (a modal hides the rest from roles). */
const numpad = (page: Page) => page.locator('[aria-label="Papan angka"]');

export const GUIDE = "Catat dalam beberapa ketukan";
export const guide = (page: Page) => page.getByRole("dialog", { name: GUIDE });

/** Closes the guide that greets a new account, and waits until the vault knows. */
export async function skipGuide(page: Page) {
  await expect(guide(page)).toBeVisible();
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/vault") && r.request().method() === "PUT" && r.ok());
  await guide(page).getByRole("button", { name: "Lewati" }).click();
  await saved;
}

/** Signs up through the screens, closes the guide, and returns the recovery words; ends on /profil. */
export async function signUp(page: Page, invite = ""): Promise<string[]> {
  const words = await register(page, invite);
  await skipGuide(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await page.waitForURL("**/profil");
  await expect(page.getByRole("button", { name: "Simpan nama" })).toBeVisible();
  return words;
}

/** Signs up through the screens and returns the recovery words; ends on Catat with the guide opening by itself. */
export async function register(page: Page, invite = ""): Promise<string[]> {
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

/** Opens one of the folded parts of Catat, unless it is open already. */
export async function unfold(page: Page, part: "Kategori" | "Tanggal" | "Catatan") {
  const button = page.locator("main").getByRole("button", { name: { Kategori: /^(Semua|Tutup) kategori$/, Tanggal: /^Tanggal: /, Catatan: /^(Tambah catatan|Catatan: .*)$/ }[part] });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
}

/** Writes the note on Catat and leaves its field open. */
export async function writeNote(page: Page, text: string) {
  await unfold(page, "Catatan");
  await page.getByLabel("Catatan (boleh kosong)").fill(text);
}

/** From Catat: unfolds the categories and opens their settings. */
export async function openSettings(page: Page) {
  await unfold(page, "Kategori");
  await page.getByRole("button", { name: "Kelola kategori" }).click();
}

export async function record(page: Page, o: { amount: string; category?: string; note?: string; type?: "Keluar" | "Masuk"; day?: "Hari ini" | "Kemarin" }) {
  if (o.type) await page.getByRole("group", { name: "Jenis catatan" }).getByRole("button", { name: o.type, exact: true }).click();
  if (o.category) {
    const tile = page.getByRole("group", { name: "Kategori", exact: true }).getByRole("button", { name: o.category, exact: true });
    if (!(await tile.isVisible())) await unfold(page, "Kategori");
    await tile.click();
  }
  if (o.day) await unfold(page, "Tanggal");
  if (o.day) await page.getByRole("group", { name: "Tanggal" }).getByRole("button", { name: o.day, exact: true }).click();
  if (o.note !== undefined) await writeNote(page, o.note);
  await typeAmount(page, o.amount);
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Tersimpan.");
}


/** The fixed "now" that `fillAccount` data belongs to: 10:00 on 12 December 2026 in Jakarta. */
export const NOW = new Date("2026-12-12T03:00:00Z");

/** From /profil: imports 30 entries of December 2026 and adds one subscription. Sets the clock to `NOW`. */
export async function fillAccount(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/profil");
  await page.getByRole("button", { name: "Impor CSV" }).click();
  const d = page.getByRole("dialog", { name: "Impor CSV" });
  const cats = ["Makan", "Transport", "Hiburan"];
  const rows = Array.from({ length: 30 }, (_, i) => `2026-12-${String((i % 12) + 1).padStart(2, "0")},${i === 0 ? "masuk,Gaji" : `keluar,${cats[i % 3]}`},${(i + 1) * 1000},catatan ${i + 1}`);
  const buffer = Buffer.from(["tanggal,jenis,kategori,jumlah,catatan", ...rows, ""].join("\n"), "utf8");
  await d.locator('input[type="file"]').setInputFiles({ name: "kas.csv", mimeType: "text/csv", buffer });
  await d.getByRole("button", { name: "Impor 30 catatan" }).click();
  await expect(d.getByText(/Selesai\. 30 catatan ditambahkan/)).toBeVisible();
  await page.goto("/langganan");
  await page.getByRole("button", { name: "Tambah langganan" }).click();
  const sub = page.getByRole("dialog", { name: "Tambah langganan" });
  await sub.getByLabel("Nama").fill("Netflix Uji");
  await sub.getByLabel("Nominal (Rp)").fill("186000");
  await sub.getByLabel("Tanggal tagihan (1–31)").fill("5");
  await pickDate(sub, "Mulai", "2026-12-01");
  await sub.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("status")).toContainText("Langganan tersimpan.");
}

/** Sets a date field through its calendar. `date` is "YYYY-MM-DD". */
export async function pickDate(scope: Page | Locator, label: string, date: string) {
  const page = "page" in scope ? scope.page() : scope;
  await scope.getByRole("button", { name: label }).click();
  const cal = page.getByRole("dialog", { name: label, exact: true });
  const [y, m, d] = date.split("-").map(Number);
  const names = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  await cal.getByRole("button", { name: /ganti bulan atau tahun/ }).click();
  for (;;) {
    const shown = Number(await cal.locator("strong").textContent());
    if (shown === y) break;
    await cal.getByRole("button", { name: shown > y ? "Tahun sebelumnya" : "Tahun berikutnya" }).click();
  }
  await cal.getByRole("button", { name: `${names[m - 1]} ${y}` }).click();
  await cal.getByRole("button", { name: new RegExp(`, ${d} ${names[m - 1]} ${y}$`) }).click();
  await expect(cal).toBeHidden();
}

/** Expenses in 6 categories on every day of November 2026 and on 1 to 12 December, as CSV rows. */
export const monthRows = () => {
  const cats = ["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan"];
  return Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")},keluar,${cats[i % 6]},${(i + 1) * 1000},`).concat(
    Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")},keluar,${cats[i % 6]},${(i + 1) * 5000},`),
  );
};

/** From any signed-in screen: imports CSV rows (tanggal,jenis,kategori,jumlah,catatan). Sets the clock to `NOW`. */
export async function importRows(page: Page, rows: string[]) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/profil");
  await page.getByRole("button", { name: "Impor CSV" }).click();
  const d = page.getByRole("dialog", { name: "Impor CSV" });
  await d.locator('input[type="file"]').setInputFiles({ name: "kas.csv", mimeType: "text/csv", buffer: Buffer.from(["tanggal,jenis,kategori,jumlah,catatan", ...rows, ""].join("\n"), "utf8") });
  await d.getByRole("button", { name: `Impor ${rows.length} catatan` }).click();
  await expect(d.getByText(/Selesai\./)).toBeVisible();
}

/** With the category settings open: adds one, optionally with a look, and waits until the form has closed. */
export async function addCategory(page: Page, name: string, look: { find?: string; icon?: string; color?: string } = {}) {
  await page.getByRole("dialog", { name: "Kategori", exact: true }).getByRole("button", { name: "Tambah kategori" }).click();
  const form = page.getByRole("dialog", { name: "Tambah kategori" });
  await form.getByLabel("Nama").fill(name);
  if (look.color) await form.getByRole("button", { name: look.color, exact: true }).click();
  if (look.find) await form.getByLabel("Cari ikon").fill(look.find);
  if (look.icon) await form.getByRole("button", { name: look.icon, exact: true }).click();
  await form.getByRole("button", { name: "Simpan" }).click();
  await expect(form).toHaveCount(0);
}

/** Answers the question before a delete. "Hapus" there is asleep for a moment, and Playwright waits for it. */
export const confirmDelete = (page: Page, title: string | RegExp = "Hapus catatan ini?") => page.getByRole("dialog", { name: title }).getByRole("button", { name: "Hapus", exact: true }).click();

/** Real touch events, which the app cannot tell from a finger. Points are given in page view coordinates. */
export async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", p?: { x: number; y: number }) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });
  return {
    down: (x: number, y: number) => send("touchStart", { x, y }),
    move: (x: number, y: number) => send("touchMove", { x, y }),
    up: () => send("touchEnd"),
    /** From one point to another in steps, about one frame apart. */
    async drag(a: { x: number; y: number }, b: { x: number; y: number }, steps = 10, up = true) {
      await send("touchStart", a);
      for (let i = 1; i <= steps; i++) {
        await send("touchMove", { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
        await new Promise((r) => setTimeout(r, 16));
      }
      if (up) await send("touchEnd");
    },
  };
}

export const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
