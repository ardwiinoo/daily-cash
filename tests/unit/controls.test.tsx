import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Calendar } from "@/components/Calendar";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateField } from "@/components/DateField";
import { SelectField } from "@/components/SelectField";
import { Switch } from "@/components/Switch";
import { TimeField } from "@/components/TimeField";
import { dateLong, monthGrid, shiftDate } from "@/lib/domain/dates";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-12T03:00:00Z") });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Calendar dates", () => {
  it("Month grid: leap year, a month starting on Sunday, whole weeks", () => {
    expect(monthGrid("2028-02-10").flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid("2026-11-01")[0][0]).toBe("2026-11-01"); // a Sunday
    expect(monthGrid("2026-12-01")[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(monthGrid("2026-12-01").every((w) => w.length === 7)).toBe(true);
  });
  it("Moving by months keeps the day, or the last one of a shorter month", () => {
    expect(shiftDate("2026-12-31", -1)).toBe("2026-11-30");
    expect(shiftDate("2026-01-15", -1)).toBe("2025-12-15");
    expect(shiftDate("2028-02-29", -12)).toBe("2027-02-28");
    expect(dateLong("2026-12-10")).toBe("Kamis, 10 Desember 2026");
  });
});

function DateHost(p: { start: string; max?: string; optional?: boolean }) {
  const [v, setV] = useState(p.start);
  return <DateField label="Tanggal" value={v} onChange={setV} max={p.max} optional={p.optional} />;
}
const openDate = async () => {
  fireEvent.click(screen.getByRole("button", { name: /^Tanggal/ }));
  return screen.findByRole("dialog", { name: "Tanggal" });
};

describe("Dates are picked in a calendar", () => {
  it("Pick a day: the calendar closes and the field shows it in words", async () => {
    render(<DateHost start="2026-12-12" />);
    const d = await openDate();
    fireEvent.click(within(d).getByRole("button", { name: "Kamis, 10 Desember 2026" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Tanggal Kamis, 10 Des 2026" })).toBeTruthy();
  });
  it("Future day: disabled, and the next month cannot be opened", async () => {
    render(<DateHost start="2026-12-12" max="2026-12-12" />);
    const d = await openDate();
    expect(within(d).getByRole("button", { name: "Minggu, 13 Desember 2026" })).toHaveProperty("disabled", true);
    expect(within(d).getByRole("button", { name: "Bulan berikutnya" })).toHaveProperty("disabled", true);
    expect(within(d).getByRole("button", { name: "Sabtu, 12 Desember 2026" }).getAttribute("aria-current")).toBe("date");
  });
  it("Far away month: twelve months and a way to change the year", async () => {
    render(<DateHost start="2026-12-12" />);
    const d = await openDate();
    fireEvent.click(within(d).getByRole("button", { name: /ganti bulan atau tahun/ }));
    fireEvent.click(within(d).getByRole("button", { name: "Tahun sebelumnya" }));
    fireEvent.click(within(d).getByRole("button", { name: "Maret 2025" }));
    expect(within(d).getByRole("grid", { name: "Maret 2025" })).toBeTruthy();
  });
  it("Optional date: Kosongkan clears it, and is not offered otherwise", async () => {
    render(<DateHost start="2026-12-12" optional />);
    fireEvent.click(within(await openDate()).getByRole("button", { name: "Kosongkan" }));
    expect(screen.getByRole("button", { name: "Tanggal Belum dipilih" })).toBeTruthy();
    expect(within(await openDate()).queryByRole("button", { name: "Kosongkan" })).toBeNull();
  });
});

describe("The calendar works with a keyboard", () => {
  it("Across a month, by week, by month, to the ends of the week, and Enter chooses", () => {
    const picked = vi.fn();
    render(<Calendar value="2026-12-01" today="2026-12-12" onPick={picked} />);
    const press = (key: string) => fireEvent.keyDown(screen.getByRole("grid"), { key });
    const focused = () => document.activeElement?.getAttribute("aria-label");
    press("ArrowLeft");
    expect(focused()).toBe("Senin, 30 November 2026");
    expect(screen.getByRole("grid", { name: "November 2026" })).toBeTruthy();
    press("ArrowDown");
    expect(focused()).toBe("Senin, 7 Desember 2026");
    press("Home");
    expect(focused()).toBe("Minggu, 6 Desember 2026");
    press("End");
    expect(focused()).toBe("Sabtu, 12 Desember 2026");
    press("PageUp");
    expect(focused()).toBe("Kamis, 12 November 2026");
    press("PageDown");
    fireEvent.click(document.activeElement!); // what Enter does on a button
    expect(picked).toHaveBeenCalledWith("2026-12-12");
  });
});

describe("Long choices open a list", () => {
  const options = ["Makan", "Transport", "Belanja", "Tagihan"].map((l) => ({ value: l, label: l }));
  function Host() {
    const [v, setV] = useState("Makan");
    return <SelectField label="Kategori" value={v} options={options} onChange={setV} />;
  }
  it("Change a category, by tap and by keyboard", async () => {
    render(<Host />);
    const open = async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Kategori/ }));
      return screen.findByRole("listbox", { name: "Kategori" });
    };
    let list = await open();
    expect(within(list).getByRole("option", { selected: true }).textContent).toBe("Makan");
    fireEvent.click(within(list).getByRole("option", { name: "Transport" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Kategori Transport" })).toBeTruthy();
    list = await open();
    within(list).getByRole("option", { selected: true }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    fireEvent.click(document.activeElement!);
    expect(screen.getByRole("button", { name: "Kategori Belanja" })).toBeTruthy();
  });
});

describe("Few choices are chips", () => {
  it("Billing cycle: both options are visible and exactly one is selected", () => {
    const change = vi.fn();
    render(<ChoiceChips label="Berulang" value="monthly" onChange={change} options={[{ value: "monthly", label: "Tiap bulan" }, { value: "yearly", label: "Tiap tahun" }]} />);
    const g = screen.getByRole("group", { name: "Berulang" });
    expect(within(g).getAllByRole("button").map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    fireEvent.click(within(g).getByRole("button", { name: "Tiap tahun" }));
    expect(change).toHaveBeenCalledWith("yearly");
  });
});

describe("Time is picked from hours and minutes", () => {
  it("Pick a time; a stored odd minute stays available", async () => {
    const change = vi.fn();
    render(<TimeField label="Jam pengingat" value="20:07" onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "Jam pengingat 20.07" }));
    const d = await screen.findByRole("dialog", { name: "Jam pengingat" });
    expect(within(d).getByRole("button", { name: "Menit 07" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(d).getByRole("button", { name: "Jam 19" }));
    fireEvent.click(within(d).getByRole("button", { name: "Menit 30" }));
    fireEvent.click(within(d).getByRole("button", { name: "Pakai jam ini" }));
    expect(change).toHaveBeenCalledWith("19:30");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Switches and files have own controls", () => {
  it("Switch: its text changes it and it is announced as a switch", () => {
    const change = vi.fn();
    render(<Switch label="Nyalakan pengingat harian" checked={false} onChange={change} />);
    expect(screen.getByRole("switch", { name: "Nyalakan pengingat harian" })).toHaveProperty("checked", false);
    fireEvent.click(screen.getByText("Nyalakan pengingat harian"));
    expect(change).toHaveBeenCalledWith(true);
  });
});

describe("No native pickers remain", () => {
  it("Scan: no select element and no date or time input in the source", () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
    const found = files("src").filter((f) => f.endsWith(".tsx") && /<select\b|type="(?:date|time|month|datetime-local)"/.test(readFileSync(f, "utf8")));
    expect(found).toEqual([]);
  });
});
