import { expect, test, type Page } from "@playwright/test";
import { axe, confirmDelete, db, finger, settle, newDevice, signIn, signUp, pickDate } from "./helpers";

const NOW = new Date("2026-12-12T03:00:00Z"); // 10:00 on 12 December 2026 in Jakarta
async function nav(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}
const userIdOf = (page: Page) => page.evaluate(async () => (await (await fetch("/api/auth/session")).json()).user_id as string);
const rowsFor = (uid: string) => db(async (c) => Number((await c.query("select count(*) as n from entries where user_id = $1", [uid])).rows[0].n));

async function start(page: Page) {
  const words = await signUp(page);
  await page.clock.setFixedTime(NOW);
  await page.goto("/langganan");
  await expect(page.getByRole("heading", { name: "Belum ada langganan" })).toBeVisible();
  return words;
}

async function addSub(page: Page, o: { name: string; amount: string; day: string; start?: string }) {
  await page.getByRole("button", { name: "Tambah langganan" }).click();
  const d = page.getByRole("dialog", { name: "Tambah langganan" });
  await d.getByLabel("Nama").fill(o.name);
  await d.getByLabel("Nominal (Rp)").fill(o.amount);
  await d.getByLabel("Tanggal tagihan (1–31)").fill(o.day);
  await pickDate(d, "Mulai", o.start ?? "2026-12-01");
  await d.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("status")).toContainText("Langganan tersimpan.");
}

test.describe("Subscriptions do not deduct from the balance automatically", () => {
  test("An overdue charge is only a forecast: no record exists until it is marked paid", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await expect(page.getByRole("heading", { name: /Terlambat · 1 · Rp 186\.000/ })).toBeVisible();
    expect(await rowsFor(uid)).toBe(0);
    await nav(page, "Riwayat");
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toBeVisible();
  });
});

test.describe("Marking a charge paid creates a real expense record", () => {
  test("One tap pays at the subscription amount; the record shows in Riwayat and undo removes it", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dibayar · 1 · Rp 186\.000/ })).toBeVisible();
    await expect.poll(() => rowsFor(uid)).toBe(1);
    await nav(page, "Riwayat");
    await expect(page.getByRole("button", { name: /Netflix Uji.*Keluar.*186\.000/ })).toBeVisible();
    await expect(page.getByText("Keluar Rp 186.000")).toBeVisible();
    await nav(page, "Langganan");
    await page.getByRole("button", { name: "Batalkan Netflix Uji" }).click();
    const ask = page.getByRole("dialog", { name: "Batalkan pembayaran Netflix Uji?" });
    await expect(ask).toContainText("Rp 186.000 tanggal 12 Des 2026 akan dihapus");
    expect(await rowsFor(uid)).toBe(1);
    await expect(page.locator("#g-paid")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await confirmDelete(page, "Batalkan pembayaran Netflix Uji?");
    await expect(page.getByRole("heading", { name: /Terlambat · 1/ })).toBeVisible();
    await expect.poll(() => rowsFor(uid)).toBe(0);
  });

  test("Ubah nominal atau tanggal lets the amount and date change; the subscription amount stays", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await page.getByRole("button", { name: "Ubah nominal atau tanggal Netflix Uji" }).click();
    const d = page.getByRole("dialog", { name: "Bayar Netflix Uji" });
    await d.getByLabel("Nominal (Rp)").fill("195000");
    await pickDate(d, "Tanggal bayar", "2026-12-10");
    await d.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("heading", { name: /Dibayar · 1 · Rp 195\.000/ })).toBeVisible();
    await expect(page.getByText("Rp 186.000 per bulan")).toBeVisible();
    await nav(page, "Riwayat");
    await expect(page.getByRole("heading", { name: /Kamis, 10 Des 2026|Jumat, 10 Des 2026/ })).toBeVisible();
  });

  test("Marked while offline: it shows as paid at once and is sent once when back online", async ({ page, context }) => {
    await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await context.setOffline(true);
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dibayar · 1/ })).toBeVisible();
    expect(await rowsFor(uid)).toBe(0);
    await context.setOffline(false);
    await expect.poll(() => rowsFor(uid), { timeout: 15000 }).toBe(1);
  });

  test("Two devices mark the same charge: exactly one record", async ({ page, browser }) => {
    const words = await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await second.clock.setFixedTime(NOW);
    await second.goto("/langganan");
    await expect(second.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" })).toBeVisible();
    await Promise.all([
      page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click(),
      second.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click(),
    ]);
    await expect(page.getByRole("heading", { name: /Dibayar · 1/ })).toBeVisible();
    await expect(second.getByRole("heading", { name: /Dibayar · 1/ })).toBeVisible();
    await expect.poll(() => rowsFor(uid)).toBe(1);
    await other.close();
  });
});

test.describe("Skip and undo", () => {
  test("Skip this month, then undo the skip", async ({ page }) => {
    await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Spotify Uji", amount: "55000", day: "5" });
    await page.getByRole("button", { name: "Lewati bulan ini Spotify Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dilewati · 1 · Rp 55\.000/ })).toBeVisible();
    expect(await rowsFor(uid)).toBe(0);
    await page.getByRole("button", { name: "Batalkan Spotify Uji" }).click();
    await expect(page.getByRole("heading", { name: /Terlambat · 1/ })).toBeVisible();
  });

  test("Deleting the record from Riwayat returns the charge to overdue", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dibayar · 1/ })).toBeVisible();
    await nav(page, "Riwayat");
    await page.getByRole("button", { name: /Netflix Uji/ }).click();
    await page.getByRole("dialog", { name: "Ubah catatan" }).getByRole("button", { name: "Hapus" }).click();
    await confirmDelete(page);
    await nav(page, "Langganan");
    await expect(page.getByRole("heading", { name: /Terlambat · 1/ })).toBeVisible();
  });
});

test.describe("Subscriptions tab badge", () => {
  test("The tab shows how many charges need attention and hides it when none", async ({ page }) => {
    await start(page);
    const tab = page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: /Langganan/ });
    await expect(tab).not.toContainText("perlu perhatian");
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await expect(tab).toContainText("1 perlu perhatian");
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    await expect(tab).not.toContainText("perlu perhatian");
  });
});

test.describe("Subscriptions are encrypted and bounded", () => {
  test("The database holds neither the subscription name nor its amount", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    const uid = await userIdOf(page);
    await expect.poll(() => rowsFor(uid)).toBe(1);
    const hits = await db(async (c) => {
      const out: string[] = [];
      for (const t of ["users", "sessions", "vault", "entries", "invites"]) {
        for (const r of (await c.query(`select * from ${t}`)).rows) {
          for (const [col, val] of Object.entries(r)) {
            const b = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
            if (b.includes(Buffer.from("Netflix Uji"))) out.push(`${t}.${col}`);
            if (Buffer.isBuffer(val) && b.includes(Buffer.from("186000"))) out.push(`${t}.${col}:amt`);
          }
        }
      }
      return out;
    });
    expect(hits).toEqual([]);
  });

  test("A validation message appears for a missing name", async ({ page }) => {
    await start(page);
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    const d = page.getByRole("dialog", { name: "Tambah langganan" });
    await d.getByRole("button", { name: "Simpan" }).click();
    const name = d.getByLabel("Nama");
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription(/Nama harus diisi/);
  });
});

test.describe("12-month forecast and accessibility", () => {
  test("Forecast shows 12 months; axe passes on the page and both sheets", async ({ page }) => {
    await start(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    await expect(page.getByRole("dialog", { name: "Tambah langganan" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    const fc = page.getByRole("region").or(page.locator("section[aria-labelledby=fc-h]"));
    await expect(fc.first()).toBeVisible();
    await expect(page.locator("section[aria-labelledby=fc-h] li")).toHaveCount(12);
    await expect(page.locator("section[aria-labelledby=fc-h] li").first()).toContainText("Des 2026");
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Ubah nominal atau tanggal Netflix Uji" }).click();
    await expect(page.getByRole("dialog", { name: "Bayar Netflix Uji" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
});

const list = (page: Page) => page.locator("section[aria-labelledby=list-h]");
const item = (page: Page, name: string) => list(page).getByRole("button", { name: new RegExp(`^${name}`) });

test.describe("Ringkasan leads to unpaid bills", () => {
  test("One unpaid bill, not part of the expenses; gone in another month and once it is paid", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await nav(page, "Ringkasan");
    const card = page.locator("section[aria-labelledby=bills-h]");
    await expect(card).toContainText("1 tagihan belum dibayar");
    await expect(card).toContainText("Rp 186.000, belum memotong saldo.");
    await expect(page.locator("section[aria-labelledby=cards-h]")).toContainText("KeluarRp 0");
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Bulan sebelumnya" }).click();
    await expect(page.getByRole("heading", { name: "Nov 2026" })).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.getByRole("button", { name: "Bulan berikutnya" }).click();
    await card.getByRole("link", { name: "Lihat tagihan" }).click();
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dibayar · 1/ })).toBeVisible();
    await nav(page, "Ringkasan");
    await expect(page.locator("section[aria-labelledby=cards-h]")).toContainText("KeluarRp 186.000");
    await expect(card).toHaveCount(0);
  });
});

test.describe("Subscriptions can be deleted", () => {
  test("Deleting keeps the payments and can be undone with paid and skipped months; a change from a second device is kept", async ({ page, browser }) => {
    const words = await start(page);
    const uid = await userIdOf(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5", start: "2026-11-01" });
    await page.getByRole("button", { name: "Tandai sudah dibayar Netflix Uji" }).first().click(); // November
    await expect.poll(() => rowsFor(uid)).toBe(1);
    await page.getByRole("button", { name: "Lewati bulan ini Netflix Uji" }).click();
    await expect(page.getByRole("heading", { name: /Dilewati · 1/ })).toBeVisible();

    await item(page, "Netflix Uji").click();
    const sheet = page.getByRole("dialog", { name: "Ubah langganan" });
    await sheet.getByRole("button", { name: "Hapus", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Hapus Netflix Uji?" })).toContainText("tetap ada di Riwayat");
    expect(await axe(page)).toEqual([]);
    await confirmDelete(page, "Hapus Netflix Uji?");
    await expect(page.getByRole("heading", { name: "Belum ada langganan" })).toBeVisible();
    expect(await rowsFor(uid)).toBe(1);

    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await second.clock.setFixedTime(NOW);
    await second.goto("/langganan");
    await addSub(second, { name: "Spotify Uji", amount: "55000", day: "20" });
    await other.close();

    await page.getByRole("button", { name: "Urungkan" }).click();
    await expect(page.getByRole("heading", { name: /Dilewati · 1/ })).toBeVisible();
    await expect(list(page).locator("li")).toHaveCount(2);
    await expect(page.getByRole("heading", { name: /Terlambat/ })).toHaveCount(0); // November is still paid
    await nav(page, "Riwayat");
    await expect(page.getByText("Rp 186.000").first()).toBeVisible();
  });

  test("Offline nothing is removed and the question says why", async ({ page, context }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await item(page, "Netflix Uji").click();
    await page.getByRole("dialog", { name: "Ubah langganan" }).getByRole("button", { name: "Hapus", exact: true }).click();
    const ask = page.getByRole("dialog", { name: "Hapus Netflix Uji?" });
    await expect(ask).toBeVisible();
    await context.setOffline(true);
    await confirmDelete(page, "Hapus Netflix Uji?");
    await expect(ask.getByRole("alert")).toContainText("Butuh koneksi");
    await ask.getByRole("button", { name: "Tidak jadi" }).click();
    await page.getByRole("dialog", { name: "Ubah langganan" }).getByRole("button", { name: "Batal", exact: true }).click();
    await expect(item(page, "Netflix Uji")).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe("Ended subscriptions are out of the way", () => {
  test("One ended: in a closed section with its number, and deletable there", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await addSub(page, { name: "Spotify Uji", amount: "55000", day: "20", start: "2026-11-01" });
    await expect(list(page).locator("details")).toHaveCount(0);
    await item(page, "Spotify Uji").click();
    const sheet = page.getByRole("dialog", { name: "Ubah langganan" });
    await pickDate(sheet, "Berakhir (boleh kosong)", "2026-12-11");
    await sheet.getByRole("button", { name: "Simpan" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(item(page, "Spotify Uji")).toBeHidden();
    await expect(item(page, "Netflix Uji")).toBeVisible();
    await list(page).getByText("Sudah berakhir (1)").click();
    await expect(item(page, "Spotify Uji")).toContainText("berakhir 11 Des 2026");
    expect(await axe(page)).toEqual([]);
    await item(page, "Spotify Uji").click();
    await expect(sheet.getByRole("button", { name: "Akhiri langganan" })).toHaveCount(0);
    await sheet.getByRole("button", { name: "Hapus", exact: true }).click();
    await confirmDelete(page, "Hapus Spotify Uji?");
    await expect(list(page).locator("details")).toHaveCount(0);
  });
});

test.describe("Delete by swiping, as in Riwayat", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("Hapus beside the row asks, and the subscription leaves the list and the forecast", async ({ page }) => {
    await start(page);
    await addSub(page, { name: "Netflix Uji", amount: "186000", day: "5" });
    await addSub(page, { name: "Spotify Uji", amount: "55000", day: "20" });
    const row = list(page).locator("li", { hasText: "Netflix Uji" });
    await row.scrollIntoViewIfNeeded();
    await settle(page);
    const b = (await row.boundingBox())!;
    await (await finger(page)).drag({ x: b.x + b.width - 12, y: b.y + b.height / 2 }, { x: b.x + b.width - 140, y: b.y + b.height / 2 });
    await settle(page);
    await page.getByRole("button", { name: "Hapus Netflix Uji Rp 186.000" }).tap();
    await expect(row).toHaveCount(1);
    await confirmDelete(page, "Hapus Netflix Uji?");
    await expect(row).toHaveCount(0);
    await expect(page.locator("section[aria-labelledby=fc-h] li").nth(1)).toContainText("Rp 55.000");
  });
});
