import AxeBuilder from "@axe-core/playwright";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { e2eAdminUrl } from "./global-setup";
import { landOnCatat } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
const axe = async (page: Page) => {
  await settle(page);
  return (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
};

const randomIp = () => `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
const spoofIp = (page: Page) => page.context().setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: e2eAdminUrl() });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function addInvite(grants = false): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await db((c) => c.query("insert into invites (token_hash, expires_at, grants_owner) values ($1, now() + interval '7 days', $2)", [hash, grants]));
  return token;
}

/** Collects CSP violations reported by the page. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);

async function signUp(page: Page, invite: string): Promise<string[]> {
  await spoofIp(page);
  await page.goto("/daftar");
  await page.getByLabel("Kode undangan").fill(invite);
  await page.getByRole("button", { name: "Lanjut" }).click();
  const list = page.getByRole("list", { name: "Frasa pemulihan" });
  await expect(list).toBeVisible();
  const words = (await list.getByRole("listitem").allTextContents()).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim());
  expect(words).toHaveLength(12);
  await page.getByRole("button", { name: "Sudah kutulis" }).click();
  const labels = await page.locator("label", { hasText: /^Kata ke-\d+$/ }).allTextContents();
  expect(labels).toHaveLength(3);
  for (const l of labels) await page.getByLabel(l, { exact: true }).fill(words[Number(l.replace("Kata ke-", "")) - 1]);
  await page.getByRole("button", { name: "Buat akun" }).click();
  await landOnCatat(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await page.waitForURL("**/profil");
  return words;
}

async function signIn(page: Page, words: string[]) {
  await spoofIp(page);
  await page.goto("/masuk");
  await page.getByLabel("Frasa pemulihan").fill(words.join(" "));
  await page.getByRole("button", { name: "Masuk" }).click();
  await landOnCatat(page);
  await page.getByRole("link", { name: "Profil" }).click();
  await page.waitForURL("**/profil");
}

const newDevice = (browser: Browser) => browser.newContext({ baseURL: "http://127.0.0.1:3003", timezoneId: "Asia/Jakarta", locale: "id-ID" });

const storedKey = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ extractable: boolean; export: string } | null>((resolve) => {
        const open = indexedDB.open("kas-keys", 1);
        open.onsuccess = () => {
          const d = open.result;
          if (!d.objectStoreNames.contains("keys")) return resolve(null);
          const get = d.transaction("keys").objectStore("keys").get("enc");
          get.onsuccess = async () => {
            const k = get.result as CryptoKey | undefined;
            if (!k) return resolve(null);
            let ex = "exported";
            try {
              await crypto.subtle.exportKey("raw", k);
            } catch {
              ex = "rejected";
            }
            resolve({ extractable: k.extractable, export: ex });
          };
        };
        open.onerror = () => resolve(null);
      }),
  );

const leaks = (text: string, words: string[]) => Array.from({ length: 10 }, (_, i) => words.slice(i, i + 3).join(" ")).some((g) => text.includes(g));

test.describe("Account screens", () => {
  test("Sign-up then sign-in on a new device, with the phrase shown once and the key non-extractable", async ({ page, browser }) => {
    await watchCsp(page);
    const words = await signUp(page, await addInvite());
    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();
    expect(await storedKey(page)).toEqual({ extractable: false, export: "rejected" });
    await page.reload();
    expect(await storedKey(page)).toEqual({ extractable: false, export: "rejected" }); // Reload keeps the key
    expect(await violations(page)).toEqual([]);

    const device = await newDevice(browser);
    const other = await device.newPage();
    await signIn(other, words);
    await expect(other.getByRole("heading", { name: "Profil" })).toBeVisible();
    await other.close();
    await device.close();
  });

  test("Sign-out removes the key and the next screen asks for the phrase", async ({ page }) => {
    const words = await signUp(page, await addInvite());
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.waitForURL("**/masuk");
    expect(await storedKey(page)).toBeNull();
    await page.goto("/profil");
    await page.waitForURL("**/masuk");
    await signIn(page, words);
    expect(await storedKey(page)).not.toBeNull();
  });

  test("Phrase check gates account creation: a wrong word sends no sign-up request", async ({ page }) => {
    await spoofIp(page);
    let registers = 0;
    page.on("request", (r) => r.url().includes("/api/auth/register") && registers++);
    await page.goto("/daftar");
    await page.getByLabel("Kode undangan").fill(await addInvite());
    await page.getByRole("button", { name: "Lanjut" }).click();
    await page.getByRole("button", { name: "Sudah kutulis" }).click();
    for (const l of await page.locator("label", { hasText: /^Kata ke-\d+$/ }).allTextContents()) await page.getByLabel(l, { exact: true }).fill("salah");
    await page.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.locator("main [role=alert]")).toContainText("belum cocok");
    expect(registers).toBe(0);
    await page.getByRole("button", { name: "Lihat frasa lagi" }).click();
    await expect(page.getByRole("list", { name: "Frasa pemulihan" })).toBeVisible();
  });

  test("Wrong phrase message is gentle and does not say whether the account exists", async ({ page }) => {
    await spoofIp(page);
    await page.goto("/masuk");
    const known = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    await page.getByLabel("Frasa pemulihan").fill(known);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.getByText("Frasa belum cocok. Coba periksa lagi tiap kata.")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/tidak ada akun|tidak ditemukan/i);
  });

  test("Phrase never leaves memory: no request body, URL, storage, or cookie holds it", async ({ page }) => {
    const seen: string[] = [];
    page.on("request", (r) => seen.push(`${r.url()} ${r.postData() ?? ""}`));
    const words = await signUp(page, await addInvite());
    const stores = await page.evaluate(async () => {
      const idb = await new Promise<string>((res) => {
        const o = indexedDB.open("kas-keys", 1);
        o.onsuccess = () => {
          const d = o.result;
          const g = d.transaction("keys").objectStore("keys").getAll();
          g.onsuccess = () => res(String(g.result.map((v: unknown) => Object.prototype.toString.call(v))));
        };
      });
      return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, idb]);
    });
    expect(leaks(seen.join("\n"), words)).toBe(false);
    expect(leaks(stores, words)).toBe(false);
    expect(leaks(JSON.stringify(await page.context().cookies()), words)).toBe(false);
  });

  test("two devices and sign out everywhere", async ({ page, browser }) => {
    const words = await signUp(page, await addInvite());
    const device = await newDevice(browser);
    const other = await device.newPage();
    await signIn(other, words);
    await page.reload();
    await expect(page.getByText("Perangkat ini", { exact: true })).toHaveCount(1);
    await expect(page.locator("main li").filter({ hasText: "Terakhir dipakai" })).toHaveCount(2);

    await page.getByRole("button", { name: "Keluar dari semua perangkat" }).click();
    await page.waitForURL("**/masuk");
    await other.goto("/profil");
    await other.waitForURL("**/masuk");
    await device.close();
  });

  test("an owner creates an invite in the app and the friend signs up with it", async ({ page, browser }) => {
    await signUp(page, await addInvite(true));
    await page.getByRole("button", { name: "Buat undangan" }).click();
    const token = (await page.getByTestId("invite-token").textContent())!.trim();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await page.getByRole("button", { name: "Selesai" }).click();
    await expect(page.getByText("Belum dipakai")).toBeVisible();
    const device = await newDevice(browser);
    const friend = await device.newPage();
    await signUp(friend, token);
    await expect(friend.getByRole("button", { name: "Buat undangan" })).toHaveCount(0); // not an owner
    await device.close();
  });

  test("delete all data and delete account need the typed word", async ({ page }) => {
    await signUp(page, await addInvite());
    await page.getByRole("button", { name: "Hapus semua data" }).click();
    const dialog = page.getByRole("dialog", { name: "Hapus semua data?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Hapus", exact: true })).toBeDisabled();
    await dialog.getByLabel("Ketik HAPUS untuk lanjut").fill("HAPUS");
    await dialog.getByRole("button", { name: "Hapus", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Semua data sudah dihapus.");

    await page.getByRole("button", { name: "Hapus akun" }).click();
    const d2 = page.getByRole("dialog", { name: "Hapus akun?" });
    await d2.getByLabel("Ketik HAPUS untuk lanjut").fill("HAPUS");
    await d2.getByRole("button", { name: "Hapus", exact: true }).click();
    await page.waitForURL("**/daftar");
    expect(await storedKey(page)).toBeNull();
  });
});

test.describe("Honest limits and accessibility", () => {
  test("Profile shows the notices and passes axe in every state", async ({ page }) => {
    await watchCsp(page);
    await signUp(page, await addInvite(true));
    await expect(page.getByText("pemilik server secara teori bisa mengirim kode berbahaya")).toBeVisible();
    await expect(page.getByText("Kalau frasa hilang, data tidak bisa dipulihkan oleh siapa pun.")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Hapus akun" }).click();
    await expect(page.getByRole("dialog", { name: "Hapus akun?" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Buat undangan" }).click();
    await expect(page.getByTestId("invite-token")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test("sign-up and sign-in screens pass axe in every step and raise no CSP violation", async ({ page }) => {
    await watchCsp(page);
    await spoofIp(page);
    await page.goto("/masuk");
    await expect(page.getByRole("heading", { name: "Masuk" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Frasa pemulihan").fill("kata salah");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.getByText("Frasa belum cocok")).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.goto("/daftar");
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Kode undangan").fill(await addInvite());
    await page.getByRole("button", { name: "Lanjut" }).click();
    await expect(page.getByRole("list", { name: "Frasa pemulihan" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Sudah kutulis" }).click();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.locator("main [role=alert]")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });
});

test.describe("Headers and storage", () => {
  test("the component gallery also raises no CSP violation", async ({ page }) => {
    await watchCsp(page);
    await page.goto("/galeri");
    await page.getByRole("button", { name: "Buka sheet" }).click();
    await expect(page.getByRole("dialog", { name: "Contoh sheet" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test("CSP nonce differs per request, policy is strict, and there is no Service Worker", async ({ page }) => {
    await spoofIp(page);
    const a = (await page.goto("/masuk"))!.headers();
    const b = (await page.goto("/masuk"))!.headers();
    const nonce = (h: Record<string, string>) => /'nonce-([^']+)'/.exec(h["content-security-policy"])![1];
    expect(nonce(a)).not.toBe(nonce(b));
    const csp = a["content-security-policy"];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp.split("; ").find((d) => d.startsWith("script-src"))).not.toContain("unsafe-inline");
    expect(a["x-content-type-options"]).toBe("nosniff");
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  });

  test("Database holds no plaintext after a full flow with an encrypted entry", async ({ page }) => {
    const words = await signUp(page, await addInvite());
    const note = "rahasia-uji-123";
    const status = await page.evaluate(async (canary) => {
      // The page encrypts with WebCrypto; the server must only ever see opaque bytes.
      const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const plain = new TextEncoder().encode(JSON.stringify({ v: 1, amt: 98765, type: "out", cat: "makan", note: canary, ts: "2026-12-20T05:00:00.000Z" }));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
      const env = new Uint8Array([1, ...iv, ...ct]);
      const b64 = btoa(String.fromCharCode(...env));
      const id = "00000000-0000-8000-8000-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(16).padStart(2, "0")).join("");
      const r = await fetch(`/api/entries/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ occurred_on: "2026-12-20", ciphertext: b64, key_version: 1 }) });
      return r.status;
    }, note);
    expect(status).toBe(201);
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await page.waitForURL("**/masuk");
    await signIn(page, words);
    const found = await db(async (c) => {
      const hits: string[] = [];
      for (const t of ["users", "sessions", "vault", "entries", "invites", "reminders", "push_subscriptions"]) {
        for (const row of (await c.query(`select * from ${t}`)).rows) {
          for (const [col, val] of Object.entries(row)) {
            const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
            for (const n of [note, '"amt"', "makan"]) if (bytes.includes(Buffer.from(n))) hits.push(`${t}.${col}:${n}`);
          }
        }
      }
      return hits;
    });
    expect(found).toEqual([]);
  });
});

test.describe("Invite pre-check before the phrase", () => {
  test("A random code shows a gentle error on step 1 and never reaches the phrase; a real code does", async ({ page }) => {
    await spoofIp(page);
    await page.goto("/daftar");
    await page.getByLabel("Kode undangan").fill("kode-asal-asalan");
    await page.getByRole("button", { name: "Lanjut" }).click();
    await expect(page.locator("main [role=alert]")).toContainText("Kode undangan tidak bisa dipakai");
    await expect(page.getByRole("list", { name: "Frasa pemulihan" })).toHaveCount(0);
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Kode undangan").fill(await addInvite());
    await page.getByRole("button", { name: "Lanjut" }).click();
    await expect(page.getByRole("list", { name: "Frasa pemulihan" })).toBeVisible();
  });
});

test.describe("Copying the recovery phrase", () => {
  test("Copy puts the shown words on the clipboard, sends and stores nothing, and axe passes", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await spoofIp(page);
    const bodies: string[] = [];
    page.on("request", (r) => void (r.postData() && bodies.push(r.postData() as string)));
    await page.goto("/daftar");
    await page.getByLabel("Kode undangan").fill(await addInvite());
    await page.getByRole("button", { name: "Lanjut" }).click();
    const list = page.getByRole("list", { name: "Frasa pemulihan" });
    await expect(list).toBeVisible();
    const words = (await list.getByRole("listitem").allTextContents()).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim());
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("");
    await page.getByRole("button", { name: "Salin frasa" }).click();
    await expect(page.getByRole("status")).toContainText("Frasa disalin");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(words.join(" "));
    expect(await axe(page)).toEqual([]);
    expect(bodies.join("\n")).not.toContain(words[0] + " " + words[1]);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain(words[0] + " " + words[1]);
    await page.getByRole("button", { name: "Sudah kutulis" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("");
  });
});
