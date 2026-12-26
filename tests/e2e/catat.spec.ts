import { expect, test, type Page } from "@playwright/test";
import { addCategory, axe, confirmDelete, db, newDevice, NOW, openCatat, openSettings, record, settle, signIn, signUp, typeAmount, unfold, writeNote } from "./helpers";

const goRiwayat = async (page: Page) => {
  await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Riwayat" }).click();
  await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
};
const row = (page: Page, text: RegExp) => page.getByRole("button", { name: text });
const userIdOf = (page: Page) => page.evaluate(async () => (await (await fetch("/api/auth/session")).json()).user_id as string);
/** Entries stored on the server for the signed-in account of this page. */
const rowsFor = async (page: Page, known?: string) => {
  const id = known ?? (await userIdOf(page));
  return db(async (c) => Number((await c.query("select count(*) as n from entries where user_id = $1", [id])).rows[0].n));
};

test.describe("Record an entry", () => {
  test("Expense: type the amount, pick a category, save, and see it in Riwayat; edit, delete and undo", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Selamat");
    await record(page, { amount: "15000", category: "Makan", note: "bakso" });
    await expect(page.getByTestId("amount")).toContainText("Rp 0"); // ready for the next entry

    await goRiwayat(page);
    const item = row(page, /Makan.*bakso.*Keluar.*15\.000/);
    await expect(item).toBeVisible();
    await expect(page.getByRole("heading", { name: "Hari ini" })).toBeVisible();

    await item.click();
    const dialog = page.getByRole("dialog", { name: "Ubah catatan" });
    await dialog.getByLabel("Nominal (Rp)").fill("20000");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(row(page, /Makan.*bakso.*20\.000/)).toBeVisible();

    await row(page, /Makan.*bakso.*20\.000/).click();
    await page.getByRole("dialog", { name: "Ubah catatan" }).getByRole("button", { name: "Hapus" }).click();
    const ask = page.getByRole("dialog", { name: "Hapus catatan ini?" });
    await expect(ask).toContainText("Makan · Hari ini · Rp 20.000");
    await expect(ask.getByRole("button", { name: "Tidak jadi" })).toBeFocused();
    expect(await axe(page)).toEqual([]);
    const sent: string[] = [];
    page.on("request", (r) => r.method() === "DELETE" && sent.push(r.url()));
    await ask.getByRole("button", { name: "Tidak jadi" }).click();
    await expect(ask).toHaveCount(0);
    // Twice in a row: the second one never answers with "Hapus".
    await dialog.getByRole("button", { name: "Hapus" }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    if (await ask.isVisible()) await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(row(page, /bakso/)).toBeVisible();
    expect(sent).toEqual([]);

    await row(page, /bakso/).click();
    await dialog.getByRole("button", { name: "Hapus" }).click();
    await confirmDelete(page);
    await expect(row(page, /bakso/)).toHaveCount(0);
    await page.getByRole("button", { name: "Urungkan" }).click();
    await expect(row(page, /Makan.*bakso.*20\.000/)).toBeVisible();
    await expect.poll(() => rowsFor(page)).toBeGreaterThan(0);
  });

  test("Income, the note limit, and an empty amount", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.locator("main [role=alert]")).toContainText("Isi nominalnya dulu");
    await unfold(page, "Catatan");
    const note = page.getByLabel("Catatan (boleh kosong)");
    await note.fill("x".repeat(250));
    expect((await note.inputValue()).length).toBe(200);
    await record(page, { amount: "2500000", type: "Masuk", category: "Gaji", note: "gaji" });
    await goRiwayat(page);
    await expect(row(page, /Gaji.*Masuk.*2\.500\.000/)).toBeVisible();
    await expect(page.getByText("Masuk Rp 2.500.000")).toBeVisible();
  });

  test("Undo right after saving removes the entry from the queue or the server", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await record(page, { amount: "5000", note: "salah" });
    await page.getByRole("button", { name: "Urungkan" }).click();
    await expect.poll(() => rowsFor(page), { timeout: 8000 }).toBe(0);
    await goRiwayat(page);
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toBeVisible();
  });

  test("Yesterday chip puts the entry under Kemarin", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await record(page, { amount: "7000", day: "Kemarin", note: "kemarin" });
    await goRiwayat(page);
    await expect(page.getByRole("heading", { name: "Kemarin" })).toBeVisible();
  });

  test("Date chips and local dates: greeting and the date follow the device clock in Jakarta", async ({ page }) => {
    await signUp(page);
    await page.clock.setFixedTime(new Date("2026-12-20T17:30:00Z")); // 00:30 on the 21st in Jakarta
    await openCatat(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Selamat malam");
    await record(page, { amount: "1000", note: "lewat tengah malam" });
    const uid = await userIdOf(page);
    await expect.poll(() => rowsFor(page)).toBe(1);
    const stored = await db(async (c) => (await c.query("select to_char(occurred_on,'YYYY-MM-DD') as d from entries where user_id = $1", [uid])).rows[0].d as string);
    expect(stored).toBe("2026-12-21");
    await page.clock.setFixedTime(new Date("2026-12-21T01:00:00Z")); // 08:00 Jakarta
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Selamat pagi");
  });

  test("The name from Profil is used in the greeting", async ({ page }) => {
    await signUp(page);
    await page.getByLabel("Namamu").fill("Dewi");
    await page.getByRole("button", { name: "Simpan nama" }).click();
    await expect(page.getByRole("status")).toContainText("Nama tersimpan.");
    await openCatat(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Dewi");
  });
});

test.describe("Search and filters", () => {
  test("Search by note, category and amount; filter by type", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await record(page, { amount: "15000", category: "Makan", note: "bakso pak joko" });
    await record(page, { amount: "40000", category: "Transport", note: "ojek" });
    await goRiwayat(page);
    await page.getByLabel("Cari catatan").fill("OJEK");
    await expect(row(page, /ojek/)).toBeVisible();
    await expect(row(page, /bakso/)).toHaveCount(0);
    await page.getByLabel("Cari catatan").fill("makan");
    await expect(row(page, /bakso/)).toBeVisible();
    await page.getByLabel("Cari catatan").fill("15.000");
    await expect(row(page, /bakso/)).toBeVisible();
    await expect(row(page, /ojek/)).toHaveCount(0);
    await page.getByLabel("Cari catatan").fill("");
    await page.getByRole("group", { name: "Jenis" }).getByRole("button", { name: "Masuk" }).click();
    // The month has entries, so a filter without a match is not an empty month.
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toHaveCount(0);
    await expect(page.getByText("Tidak ada catatan yang cocok.")).toBeVisible();
    await page.getByRole("button", { name: "Hapus pencarian" }).click();
    await expect(row(page, /bakso/)).toBeVisible();
  });
});

test.describe("Honest offline limits", () => {
  test("Offline: Simpan works, the notice shows, and going online sends it once", async ({ page, context }) => {
    await signUp(page);
    await openCatat(page);
    const uid = await userIdOf(page);
    await context.setOffline(true);
    await expect(page.getByText("Kamu sedang offline.")).toBeVisible();
    await record(page, { amount: "12000", note: "offline" });
    await expect(page.getByText("1 catatan menunggu terkirim.")).toBeVisible();
    expect(await rowsFor(page, uid)).toBe(0);
    await context.setOffline(false);
    await expect(page.getByText("menunggu terkirim")).toHaveCount(0, { timeout: 15000 });
    await expect.poll(() => rowsFor(page, uid)).toBe(1);
    await page.reload();
    await page.getByRole("group", { name: "Papan angka" }).waitFor();
    await expect.poll(() => rowsFor(page, uid)).toBe(1); // replaying twice never duplicates
  });

  test("Offline: categories cannot be changed and say so", async ({ page, context }) => {
    await signUp(page);
    await openCatat(page);
    await openSettings(page);
    const dialog = page.getByRole("dialog", { name: "Kategori", exact: true });
    await expect(dialog).toBeVisible();
    await context.setOffline(true);
    await dialog.getByRole("button", { name: "Tambah kategori" }).click();
    const form = page.getByRole("dialog", { name: "Tambah kategori" });
    await form.getByLabel("Nama").fill("Kopi");
    await form.getByRole("button", { name: "Simpan" }).click();
    await expect(form.getByRole("alert")).toContainText("Butuh koneksi");
  });

  test("History shows a pending entry with a mark while the server cannot be reached", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await page.route("**/api/entries/*", (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
    await record(page, { amount: "9000", note: "tertahan" });
    await goRiwayat(page);
    await expect(row(page, /tertahan.*Menunggu terkirim/)).toBeVisible();
    expect(await rowsFor(page)).toBe(0);
  });
});

test.describe("Categories on two devices", () => {
  test("Two devices add different categories at once and both appear", async ({ page, browser }) => {
    const words = await signUp(page);
    await openCatat(page);
    const other = await newDevice(browser);
    const second = await other.newPage();
    await signIn(second, words);
    await openCatat(second);
    const add = async (p: Page, name: string) => {
      await openSettings(p);
      const d = p.getByRole("dialog", { name: "Kategori", exact: true });
      await addCategory(p, name);
      await expect(d.getByRole("listitem").filter({ hasText: name })).toBeVisible();
      await d.getByRole("button", { name: "Selesai" }).click();
    };
    await Promise.all([add(page, "Kopi"), add(second, "Pulsa")]);
    for (const p of [page, second]) {
      await p.reload();
      const cats = p.getByRole("group", { name: "Kategori", exact: true });
      await unfold(p, "Kategori");
      await expect(cats.getByRole("button", { name: "Kopi", exact: true })).toBeVisible();
      await expect(cats.getByRole("button", { name: "Pulsa", exact: true })).toBeVisible();
    }
    await other.close();
  });

  test("Rename keeps old entries, archive hides it for new entries only, and the keyboard reaches every action", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await record(page, { amount: "3000", category: "Hiburan", note: "film" });
    await openSettings(page);
    const d = page.getByRole("dialog", { name: "Kategori", exact: true });
    await d.getByRole("button", { name: "Ubah Hiburan" }).click();
    const form = page.getByRole("dialog", { name: "Ubah kategori" });
    await form.getByLabel("Nama").fill("Senang-senang");
    await form.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(d.getByRole("listitem").filter({ hasText: "Senang-senang" })).toBeVisible();
    await d.getByRole("button", { name: "Ubah Senang-senang" }).press("Enter");
    await form.getByRole("button", { name: "Arsipkan" }).press("Enter");
    await d.getByText("Diarsipkan (1)").click();
    await expect(d.getByRole("button", { name: "Pulihkan Senang-senang" })).toBeVisible();
    await d.getByRole("button", { name: "Selesai" }).click();
    await unfold(page, "Kategori");
    await expect(page.getByRole("button", { name: "Lainnya", exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "Kategori", exact: true }).getByRole("button", { name: "Senang-senang" })).toHaveCount(0);
    await goRiwayat(page);
    await expect(row(page, /Senang-senang.*film/)).toBeVisible();
  });
});

test.describe("Export", () => {
  test("CSV downloads with the header, BOM, and an injected formula is prefixed", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    await record(page, { amount: "15000", category: "Makan", note: "=1+1" });
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Profil" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Ekspor CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^kas-harian-\d{4}-\d{2}-\d{2}\.csv$/);
    const path = await download.path();
    const text = (await import("node:fs")).readFileSync(path, "utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split("\r\n");
    expect(lines[0]).toBe("tanggal,jenis,kategori,jumlah,catatan");
    expect(lines[1]).toMatch(/^\d{4}-\d{2}-\d{2},keluar,Makan,15000,'=1\+1$/);
  });
});

test.describe("No plaintext on the server", () => {
  test("After the full flow the database holds no note, amount, category name, or search text", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const canaryNote = "CATATAN-CANARY-7731";
    await record(page, { amount: "987654", category: "Kesehatan", note: canaryNote });
    await openSettings(page);
    const d = page.getByRole("dialog", { name: "Kategori", exact: true });
    await addCategory(page, "KategoriCanary");
    await expect(d.getByRole("listitem").filter({ hasText: "KategoriCanary" })).toBeVisible();
    await d.getByRole("button", { name: "Selesai" }).click();
    await goRiwayat(page);
    await page.getByLabel("Cari catatan").fill("SEARCH-CANARY-55");
    await expect(page.getByText("Tidak ada catatan yang cocok.")).toBeVisible();
    await expect.poll(() => rowsFor(page)).toBe(1);
    const found = await db(async (c) => {
      const hits: string[] = [];
      for (const t of ["users", "sessions", "vault", "entries", "invites"]) {
        for (const r of (await c.query(`select * from ${t}`)).rows) {
          for (const [col, val] of Object.entries(r)) {
            const bytes = Buffer.isBuffer(val) ? val : Buffer.from(typeof val === "string" ? val : "", "utf8");
            const needles = [canaryNote, "KategoriCanary", "SEARCH-CANARY-55", "Kesehatan", '"amt"'];
            for (const n of needles) if (bytes.includes(Buffer.from(n))) hits.push(`${t}.${col}:${n}`);
            if (Buffer.isBuffer(val) && bytes.includes(Buffer.from("987654"))) hits.push(`${t}.${col}:amount`);
          }
        }
      }
      return hits;
    });
    expect(found).toEqual([]);
  });
});

test.describe("The chosen date is visible on Catat", () => {
  test("Another day and another year; the calendar opens on the chosen date; saving goes back to today", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signUp(page);
    await page.clock.setFixedTime(NOW);
    await openCatat(page);
    const button = page.getByRole("button", { name: /^Tanggal: / });
    const chips = page.getByRole("group", { name: "Tanggal" }).getByRole("button");
    const fill = () => button.evaluate((e) => getComputedStyle(e).backgroundColor);
    const plain = await fill();
    const cal = page.getByRole("dialog", { name: "Pilih tanggal" });
    const pick = async (day: string, back = 0) => {
      await unfold(page, "Tanggal");
      expect(await chips.evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size)).toBe(1);
      const right = (await chips.last().boundingBox())!;
      expect(right.x + right.width).toBeLessThanOrEqual(334); // room for wider letters elsewhere
      await chips.filter({ hasText: "Tanggal lain" }).click();
      for (let i = 0; i < back; i++) await cal.getByRole("button", { name: "Bulan sebelumnya" }).click();
      await cal.getByRole("button", { name: day }).click();
      await expect(cal).toHaveCount(0);
      await expect(chips).toHaveCount(0);
      await expect(button).toBeFocused();
    };
    await pick("Sabtu, 5 Desember 2026");
    await expect(page.getByRole("button", { name: "Tanggal: Sabtu, 5 Desember 2026", exact: true })).toBeVisible();
    await expect(button.getByText("Sab, 5 Des", { exact: true })).toBeVisible();
    expect(await fill()).not.toBe(plain);
    const pad = (await page.getByRole("group", { name: "Papan angka" }).boundingBox())!;
    expect(pad.y + pad.height).toBeLessThanOrEqual((await page.getByRole("button", { name: "Simpan", exact: true }).boundingBox())!.y);
    expect(await axe(page)).toEqual([]);

    await unfold(page, "Tanggal");
    await expect(chips.filter({ hasText: "Tanggal lain" })).toHaveAttribute("aria-pressed", "true");
    await chips.filter({ hasText: "Tanggal lain" }).click();
    await expect(cal.locator('td[aria-selected="true"]').getByRole("button", { name: "Sabtu, 5 Desember 2026" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await pick("Selasa, 30 Desember 2025", 12);
    await expect(button.getByText("30 Des 2025", { exact: true })).toBeVisible();
    await page.screenshot({ path: "screens/catat-tanggal-360x740.png" });
    await typeAmount(page, "5000");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(button).toHaveText("Tanggal: Hari ini");
    expect(await fill()).toBe(plain);
  });

  test("Date chips and local dates: yesterday in two taps", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const button = page.getByRole("button", { name: /^Tanggal: / });
    await button.click();
    await page.getByRole("button", { name: "Kemarin", exact: true }).click();
    await expect(button).toHaveText("Tanggal: Kemarin");
    await expect(button).toBeFocused();
    await expect(page.getByRole("group", { name: "Tanggal" })).toHaveCount(0);
  });
});

test.describe("The note unfolds when needed", () => {
  test("Add a note, fold it with Enter, save it; also saved while the field is open", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    const uid = await userIdOf(page);
    await page.getByRole("button", { name: "Tambah catatan" }).click();
    await expect(page.getByLabel("Catatan (boleh kosong)")).toBeFocused();
    await page.keyboard.type("bakso");
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Catatan (boleh kosong)")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Catatan: bakso", exact: true })).toBeFocused();
    expect(await rowsFor(page, uid)).toBe(0);
    await typeAmount(page, "5000");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByRole("button", { name: "Tambah catatan" })).toBeVisible();
    await expect.poll(() => rowsFor(page, uid)).toBe(1);

    await writeNote(page, "soto");
    await typeAmount(page, "6000");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByLabel("Catatan (boleh kosong)")).toHaveCount(0);
    await goRiwayat(page);
    await expect(row(page, /bakso/)).toHaveCount(1);
    await expect(row(page, /soto/)).toHaveCount(1);
  });
});

test.describe("Accessible screens", () => {
  test("axe passes on Catat, the date sheet, category settings, and Riwayat in each state", async ({ page }) => {
    await signUp(page);
    await openCatat(page);
    expect(await axe(page)).toEqual([]);

    await unfold(page, "Tanggal");
    await page.getByRole("group", { name: "Tanggal" }).getByRole("button", { name: "Tanggal lain" }).click();
    await expect(page.getByRole("dialog", { name: "Pilih tanggal" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");

    await openSettings(page);
    await expect(page.getByRole("dialog", { name: "Kategori", exact: true })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");

    await goRiwayat(page);
    await expect(page.getByText("Belum ada catatan di bulan ini.")).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Catat" }).click();
    await record(page, { amount: "15000", category: "Makan", note: "bakso" });
    await record(page, { amount: "2000000", type: "Masuk", category: "Gaji" });
    await goRiwayat(page);
    await expect(row(page, /Makan/)).toBeVisible();
    expect(await axe(page)).toEqual([]);

    await page.getByLabel("Cari catatan").fill("bakso");
    await expect(page.getByText(/cocok/)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Cari catatan").fill("");

    await row(page, /Makan/).click();
    await expect(page.getByRole("dialog", { name: "Ubah catatan" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await settle(page);
  });

  test("Tab bar shows all five screens", async ({ page }) => {
    await signUp(page);
    await expect(page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link")).toHaveText(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
  });
});
