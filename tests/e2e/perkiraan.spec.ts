import { expect, test, type Page } from "@playwright/test";
import { axe, fillAccount, settle, signUp } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

const chart = (page: Page) => page.getByRole("slider", { name: "Perkiraan saldo" });
const line = (page: Page) => chart(page).locator("xpath=../p").first();
const near = async (page: Page) => {
  await page.goto("/langganan");
  await page.getByRole("heading", { name: "Perkiraan saldo" }).scrollIntoViewIfNeeded();
};

test.describe("The projection can be read by everyone", () => {
  test("Read a date by touch and by keyboard; 6 and 12 months; axe passes; the sheet previews without a request", async ({ page }) => {
    await signUp(page);
    await fillAccount(page); // balance -463.000, one overdue charge of 186.000, then one each month
    await near(page);
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-phase", "still");
    const region = page.getByRole("region", { name: "Perkiraan saldo" });
    await expect(region).toContainText("hanya menghitung langganan, tanpa pemasukan dan belanja lain");
    // Today counts the overdue one, then January to June.
    await expect(region).toContainText("−Rp 463.000 hari ini jadi sekitar −Rp 1.765.000 pada 12 Jun 2027");
    const b = (await chart(page).boundingBox())!;
    await page.mouse.click(b.x + b.width - 3, b.y + b.height / 2);
    await expect(line(page)).toHaveText("12 Jun 2027: perkiraan −Rp 1.765.000");
    await chart(page).focus();
    await page.keyboard.press("Home");
    await expect(chart(page)).toHaveAttribute("aria-valuetext", "12 Sep 2026: Rp 0");
    await region.getByRole("button", { name: "12 bulan" }).click();
    await expect(region).toContainText("−Rp 2.881.000 pada 12 Des 2027");
    await settle(page);
    expect(await axe(page)).toEqual([]);

    const sent: string[] = [];
    page.on("request", (r) => r.url().includes("/api/") && sent.push(r.url()));
    await page.getByRole("button", { name: "Tambah langganan" }).click();
    const d = page.getByRole("dialog", { name: "Tambah langganan" });
    await expect(d.getByText(/Setahun jadi/)).toHaveCount(0);
    await d.getByLabel("Nominal (Rp)").fill("65000");
    await expect(d.getByText("Setahun jadi Rp 780.000.")).toBeVisible();
    await expect(d.getByText(/Perkiraan saldo 12 bulan lagi/)).toContainText("−Rp 2.881.000 tanpa");
    await expect(d.getByRole("alert")).toHaveCount(0);
    expect(await axe(page)).toEqual([]);
    expect(sent).toEqual([]);
  });
});

test.describe("The estimate is honest", () => {
  test("Real figures unchanged: an unpaid subscription is not in Ringkasan", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    await near(page);
    await expect(chart(page)).toBeVisible();
    await page.goto("/ringkasan");
    await expect(page.getByText("Saldo total: −Rp 463.000")).toBeVisible();
    await expect(page.getByRole("region", { name: "Bulan ini dalam angka" })).toContainText("Rp 464.000");
  });

  test("Balance unknown: no line, a gentle message, the 12-month list stays, and Retry works", async ({ page }) => {
    await signUp(page);
    await fillAccount(page);
    let broken = true;
    await page.route("**/api/entries?**", (r) => (broken && !new URL(r.request().url()).searchParams.has("from") ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
    await near(page);
    const region = page.getByRole("region", { name: "Perkiraan saldo" });
    await expect(region).toContainText("belum bisa dimuat");
    await expect(chart(page)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Perkiraan tagihan 12 bulan" })).toContainText("Jan 2027");
    broken = false;
    await region.getByRole("button", { name: "Coba lagi" }).click();
    await expect(chart(page)).toBeVisible();
  });
});
