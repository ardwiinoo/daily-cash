// @vitest-environment node
import { describe, expect, it } from "vitest";
import { backspace, formatRupiah, MAX_AMOUNT, parseDigits, pressDigit } from "@/lib/domain/money";
import { addDays, dateChip, dayLabel, isAllowedDate, isRealDate, monthRange, previousMonth, todayLocal, yesterday } from "@/lib/domain/dates";
import { greeting } from "@/lib/domain/greeting";

const press = (digits: number[], start = 0) => digits.reduce((n, d) => pressDigit(n, d), start);

describe("Amounts are whole rupiah", () => {
  it("Typing an amount: 1,5,0,0,0 shows 15.000 and the value is the integer 15000", () => {
    const n = press([1, 5, 0, 0, 0]);
    expect(n).toBe(15000);
    expect(formatRupiah(n)).toBe("15.000");
    expect(Number.isInteger(n)).toBe(true);
  });
  it("Backspace and clear: 15.000 -> 1.500 -> 0", () => {
    expect(formatRupiah(backspace(15000))).toBe("1.500");
    expect(backspace(5)).toBe(0);
    expect(formatRupiah(0)).toBe("0");
  });
  it("Maximum amount: another digit is ignored", () => {
    expect(press([9, 9, 9, 9, 9, 9, 9, 9, 9, 9])).toBe(MAX_AMOUNT);
    expect(pressDigit(MAX_AMOUNT, 1)).toBe(MAX_AMOUNT);
    expect(formatRupiah(MAX_AMOUNT)).toBe("9.999.999.999");
  });
  it("Leading zero: 0 then 7 is 7", () => {
    expect(press([0, 7])).toBe(7);
  });
  it("parses typed digits with dots and refuses junk or too-large values", () => {
    expect(parseDigits("15.000")).toBe(15000);
    expect(parseDigits(" 2 500 ")).toBe(2500);
    expect(parseDigits("12a")).toBeNull();
    expect(parseDigits("")).toBeNull();
    expect(parseDigits("10000000000")).toBeNull();
  });
  it("formats group boundaries", () => {
    expect([1, 999, 1000, 1234567].map(formatRupiah)).toEqual(["1", "999", "1.000", "1.234.567"]);
  });
});

describe("Date chips and local dates", () => {
  it("Yesterday across a month boundary and a leap day", () => {
    expect(yesterday("2027-03-01")).toBe("2027-02-28");
    expect(yesterday("2028-03-01")).toBe("2028-02-29");
    expect(yesterday("2027-01-01")).toBe("2026-12-31");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("Local date, not UTC: a local 00:30 is that same calendar date whatever the host zone", () => {
    expect(todayLocal(new Date(2026, 11, 21, 0, 30))).toBe("2026-12-21");
    expect(todayLocal(new Date(2026, 11, 20, 23, 59))).toBe("2026-12-20");
  });
  it("Future date refused, real dates only, 2000..2100", () => {
    expect(isAllowedDate("2026-12-21", "2026-12-21")).toBe(true);
    expect(isAllowedDate("2026-12-22", "2026-12-21")).toBe(false);
    expect(isRealDate("2026-02-30")).toBe(false);
    expect(isRealDate("1999-12-31")).toBe(false);
    expect(isRealDate("2101-01-01")).toBe(false);
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("26-1-1")).toBe(false);
  });
  it("labels days in Indonesian", () => {
    expect(dayLabel("2026-12-21", "2026-12-21")).toBe("Hari ini");
    expect(dayLabel("2026-12-20", "2026-12-21")).toBe("Kemarin");
    expect(dayLabel("2026-12-19", "2026-12-21")).toBe("Sabtu, 19 Des 2026");
  });
  it("month helpers", () => {
    expect(monthRange("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29", key: "2028-02" });
    expect(previousMonth("2027-01-15")).toBe("2026-12-01");
    expect(previousMonth("2026-12-01")).toBe("2026-11-01");
  });
});

describe("Greeting", () => {
  it("Greeting boundaries", () => {
    const words = [3, 4, 10, 11, 14, 15, 17, 18].map((h) => greeting(h).replace("Selamat ", ""));
    expect(words).toEqual(["malam", "pagi", "pagi", "siang", "siang", "sore", "sore", "malam"]);
  });
  it("With and without a name", () => {
    expect(greeting(9, "Dewi")).toBe("Selamat pagi, Dewi");
    expect(greeting(9, "")).toBe("Selamat pagi");
    expect(greeting(9, "  ")).toBe("Selamat pagi");
  });
});

describe("The chosen date is visible on Catat", () => {
  it("Another day: short, without the year; another year: with it", () => {
    expect(dateChip("2026-12-05", "2026-12-12")).toBe("Sab, 5 Des");
    expect(dateChip("2025-12-30", "2026-12-12")).toBe("30 Des 2025");
    expect(dateChip("2026-01-01", "2026-12-12")).toBe("Kam, 1 Jan");
  });
});
