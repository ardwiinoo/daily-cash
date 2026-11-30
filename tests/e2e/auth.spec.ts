import { createHash, randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";

// Hanya data sintetis. Basis data uji sekali pakai dibuat oleh tests/e2e/run.mjs.

const b64u = (b: Buffer) => b.toString("base64url");

async function makeInvite(): Promise<string> {
  const token = b64u(randomBytes(32));
  const c = new pg.Client({ connectionString: process.env.E2E_MIGRATE_URL });
  await c.connect();
  await c.query("INSERT INTO invites (token_hash, expires_at) VALUES ($1, now() + interval '7 days')", [
    createHash("sha256").update(token, "utf8").digest(),
  ]);
  await c.end();
  return token;
}

/** Mengumpulkan semua kesalahan konsol, galat halaman, dan pelanggaran CSP. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return problems;
}

async function registerFlow(page: Page, invite: string): Promise<string[]> {
  await page.goto(`/daftar?i=${invite}`);
  await expect(page.getByRole("heading", { name: "Buat akun" })).toBeVisible();
  await page.getByRole("button", { name: "Buat 12 kata saya" }).click();
  await expect(page.getByTestId("phrase")).toBeVisible();
  const phrase = (await page.locator('[data-testid="phrase"] .dc-mono').allTextContents()).map((s) => s.trim());
  expect(phrase).toHaveLength(12);
  // belum dicentang: tombol lanjut mati
  await expect(page.getByRole("button", { name: "Lanjut ke uji ulang" })).toBeDisabled();
  await page.getByLabel("Saya sudah menyimpan 12 kata ini").check();
  await page.getByRole("button", { name: "Lanjut ke uji ulang" }).click();
  // jawaban salah ditolak
  const inputs = page.locator('input[data-testid^="retest-"]');
  await expect(inputs).toHaveCount(3);
  await inputs.nth(0).fill("salah");
  await inputs.nth(1).fill("salah");
  await inputs.nth(2).fill("salah");
  await page.getByRole("button", { name: "Buat akun" }).click();
  await expect(page.locator("p.dc-error")).toContainText("belum cocok");
  for (let i = 0; i < 3; i++) {
    const tid = await inputs.nth(i).getAttribute("data-testid");
    const n = Number(tid!.split("-")[1]);
    await inputs.nth(i).fill(phrase[n - 1]);
  }
  await page.getByRole("button", { name: "Buat akun" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Catat" })).toBeVisible();
  return phrase;
}

async function pastePhrase(page: Page, phrase: string[]) {
  await page.getByTestId("word-1").focus();
  await page.evaluate((text) => {
    const el = document.querySelector('[data-testid="word-1"]')!;
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, phrase.join(" "));
}

let sharedPhrase: string[] = [];

test.describe.serial("auth ujung ke ujung", () => {
  test("tanpa undangan valid: 'Pendaftaran hanya dengan undangan'; halaman aplikasi butuh login", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/daftar");
    await expect(page.getByRole("heading", { name: "Pendaftaran hanya dengan undangan" })).toBeVisible();
    await page.goto("/daftar?i=tokenpalsutokenpalsutokenpalsu");
    await expect(page.getByRole("heading", { name: "Pendaftaran hanya dengan undangan" })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL(/\/masuk$/);
    await page.goto("/profil");
    await expect(page).toHaveURL(/\/masuk$/);
    expect(problems).toEqual([]);
  });

  test("daftar dengan undangan, simpan frasa, uji ulang, kunci non-extractable di perangkat, cookie aman", async ({ page, context }) => {
    const problems = watch(page);
    const invite = await makeInvite();
    sharedPhrase = await registerFlow(page, invite);

    // cookie sesi: HttpOnly, Secure, SameSite=Lax, Path=/, awalan __Host-
    const cookies = await context.cookies();
    const sess = cookies.find((c) => c.name === "__Host-session")!;
    expect(sess).toBeTruthy();
    expect(sess).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
    // tidak terlihat oleh JavaScript, dan tidak ada token di localStorage/sessionStorage
    const visible = await page.evaluate(() => ({
      cookie: document.cookie,
      ls: JSON.stringify({ ...localStorage }),
      ss: JSON.stringify({ ...sessionStorage }),
    }));
    expect(visible.cookie).not.toContain("session");
    expect(visible.ls).not.toContain(sess.value);
    expect(visible.ss).not.toContain(sess.value);

    // enc_key: CryptoKey non-extractable di IndexedDB
    const key = await page.evaluate(
      () =>
        new Promise<{ extractable: boolean; type: string; algo: string }>((resolve, reject) => {
          const open = indexedDB.open("kas-keystore", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction("keys").objectStore("keys").get("account");
            get.onsuccess = () => resolve({ extractable: get.result.encKey.extractable, type: get.result.encKey.type, algo: get.result.encKey.algorithm.name });
            get.onerror = () => reject(get.error);
          };
        }),
    );
    expect(key).toEqual({ extractable: false, type: "secret", algo: "AES-GCM" });

    // frasa dan kunci tidak pernah dikirim ke server: periksa isi permintaan jaringan lewat reload tidak perlu;
    // pastikan frasa tidak tersimpan di storage mana pun
    const all = await page.evaluate(async () => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.documentElement.outerHTML);
    expect(all).not.toContain(sharedPhrase.join(" "));

    expect(problems).toEqual([]);
  });

  test("profil: perangkat aktif, keluar dari perangkat ini menghapus kunci dan sesi", async ({ page, context }) => {
    // masuk lagi di konteks ini lewat sesi yang ada: buat konteks baru karena konteks lama dipakai tes sebelumnya
    const problems = watch(page);
    await context.clearCookies();
    await page.goto("/masuk");
    await pastePhrase(page, sharedPhrase);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL("/");
    await page.getByRole("link", { name: "Profil" }).click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByTestId("devices").getByText("perangkat ini")).toBeVisible();
    await page.getByRole("button", { name: "Keluar dari perangkat ini" }).click();
    await expect(page).toHaveURL(/\/masuk$/);
    const hasKey = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const open = indexedDB.open("kas-keystore", 1);
          open.onsuccess = () => {
            const get = open.result.transaction("keys").objectStore("keys").get("account");
            get.onsuccess = () => resolve(get.result !== undefined);
          };
        }),
    );
    expect(hasKey).toBe(false);
    await page.goto("/profil");
    await expect(page).toHaveURL(/\/masuk$/); // sesi sudah dicabut di server
    expect(problems).toEqual([]);
  });

  test("masuk lagi di konteks bersih dengan 12 kata (tempel penuh); tanpa kesalahan konsol", async ({ browser }) => {
    const ctx: BrowserContext = await browser.newContext();
    const page = await ctx.newPage();
    const problems = watch(page);
    await page.goto("/masuk");
    await pastePhrase(page, sharedPhrase);
    for (let i = 0; i < 12; i++) await expect(page.getByTestId(`word-${i + 1}`)).toHaveValue(sharedPhrase[i]);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Catat" })).toBeVisible();
    // tab lain berfungsi dan sesi dipakai ulang
    await page.getByRole("link", { name: "Ringkasan" }).click();
    await expect(page.getByRole("heading", { name: "Ringkasan" })).toBeVisible();
    expect(problems).toEqual([]);
    await ctx.close();
  });

  test("masuk dengan mengetik kata satu per satu juga bisa", async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto("/masuk");
    for (let i = 0; i < 12; i++) await page.getByTestId(`word-${i + 1}`).fill(sharedPhrase[i].toUpperCase());
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL("/");
    await ctx.close();
  });

  test("frasa salah/rusak: pesan sama 'Frasa tidak cocok'", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.7.7.7" } });
    const page = await ctx.newPage();
    await page.goto("/masuk");
    await page.getByTestId("word-1").fill("abandon"); // kurang dari 12 kata
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator("p.dc-error")).toHaveText("Frasa tidak cocok");
    await ctx.close();
  });

  test("6 percobaan login gagal diblokir", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.9.9.9" } });
    const page = await ctx.newPage();
    const wrong = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about".split(" ");
    await page.goto("/masuk");
    for (let n = 1; n <= 5; n++) {
      await pastePhrase(page, wrong);
      await page.getByRole("button", { name: "Masuk" }).click();
      await expect(page.locator("p.dc-error")).toHaveText("Frasa tidak cocok");
    }
    await pastePhrase(page, wrong);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator("p.dc-error")).toContainText("Terlalu banyak percobaan");
    // frasa yang benar pun ditahan selama blokir (dari IP yang sama)
    await pastePhrase(page, sharedPhrase);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator("p.dc-error")).toContainText("Terlalu banyak percobaan");
    await ctx.close();
  });
});

test.describe("CSP dan header keamanan", () => {
  test("CSP ber-nonce tanpa unsafe-inline untuk skrip; SRI; skrip sisipan diblokir", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    const res = await page.goto("/masuk");
    const h = res!.headers();
    const csp = h["content-security-policy"];
    expect(csp).toBeTruthy();
    const script = csp.split(";").map((s) => s.trim()).find((s) => s.startsWith("script-src"))!;
    expect(script).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).not.toMatch(/style-src [^;]*'unsafe-inline'/); // gaya: hanya atribut (style-src-attr)
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("no-referrer");
    expect(h["x-powered-by"]).toBeUndefined();

    // nonce unik per permintaan
    const res2 = await page.goto("/masuk");
    const n1 = /'nonce-([^']+)'/.exec(csp)![1];
    const n2 = /'nonce-([^']+)'/.exec(res2!.headers()["content-security-policy"])![1];
    expect(n1).not.toBe(n2);

    // semua <script> membawa nonce; berkas JS statis memakai integrity (SRI)
    const info = await page.evaluate(() => {
      const scripts = [...document.querySelectorAll("script")];
      return {
        withoutNonce: scripts.filter((s) => !s.nonce && !s.getAttribute("nonce")).length,
        srcScripts: scripts.filter((s) => s.src).length,
        withIntegrity: scripts.filter((s) => s.src && s.integrity).length,
        missing: scripts.filter((s) => s.src && !s.integrity).map((s) => s.src),
      };
    });
    expect(info.srcScripts).toBeGreaterThan(0);
    expect(info.withoutNonce).toBe(0);
    // Batasan Next (SRI eksperimental + render dinamis ber-nonce): chunk halaman/layout (app/**) tidak diberi
    // integrity oleh Next; runtime/framework/main diberi. Chunk itu tetap dibatasi nonce + strict-dynamic + 'self'.
    expect(info.withIntegrity).toBeGreaterThanOrEqual(4);
    for (const src of info.missing) {
      expect(src, "hanya chunk halaman/layout/lazy yang boleh tanpa integrity").toMatch(/\/_next\/static\/chunks\/(app\/|\(|\d+-)/);
    }

    // Vektor XSS nyata: HTML sisipan dengan penanganan peristiwa inline (onerror) dan URL javascript:
    // harus diblokir CSP (tidak ada 'unsafe-inline' untuk skrip). Catatan: 'strict-dynamic' memang mengizinkan
    // skrip yang DIBUAT oleh skrip tepercaya, jadi createElement('script') bukan vektor yang diuji di sini.
    const ran = await page.evaluate(async () => {
      const w = window as unknown as { __injected?: boolean };
      const box = document.createElement('div');
      box.innerHTML = '<img src="x" onerror="window.__injected=true"><a id="jsurl" href="javascript:window.__injected=true">x</a>';
      document.body.appendChild(box);
      (document.getElementById('jsurl') as HTMLAnchorElement).click();
      await new Promise((r) => setTimeout(r, 300));
      return w.__injected === true;
    });
    expect(ran).toBe(false);
    expect(problems).toEqual([]);
  });

  test("respons API tidak bisa dipakai lintas-origin dan tanpa cookie = 401", async ({ request }) => {
    const me = await request.get("/api/me");
    expect(me.status()).toBe(401);
    const post = await request.post("/api/auth/logout-all", { headers: { origin: "https://jahat.example" } });
    expect(post.status()).toBe(403);
    const noOrigin = await request.post("/api/auth/login", { data: {} });
    expect(noOrigin.status()).toBe(403);
    expect((await request.get("/api/healthz")).status()).toBe(200);
  });
});
