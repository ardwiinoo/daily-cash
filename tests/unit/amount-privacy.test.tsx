import { readdirSync, readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DailyBars, Donut } from "@/components/app/Charts";
import { Count } from "@/components/app/Count";
import { MASK, MoneyTitle, useMoney } from "@/components/app/money";
import { dailySeries } from "@/lib/domain/summary";
import { setAmountsHidden } from "@/lib/client/privacy";

const Amounts = ({ of }: { of: number[] }) => {
  const { rp, signed } = useMoney();
  return of.map((n, i) => <p key={i} data-testid="n">{n < 0 ? signed(n) : rp(n)}</p>);
};
const shown = () => screen.getAllByTestId("n").map((e) => e.textContent);
const eye = () => screen.getByRole("button", { name: /nominal$/ });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => setAmountsHidden(false));
  localStorage.clear();
});

describe("Amounts can be hidden with one tap", () => {
  it("Hide and show again; the size and the sign are not given away", () => {
    render(<><MoneyTitle>Ringkasan</MoneyTitle><Amounts of={[5000, 12_500_000, -300]} /></>);
    expect(shown()).toEqual(["Rp 5.000", "Rp 12.500.000", "−Rp 300"]);
    expect(eye().getAttribute("aria-label")).toBe("Sembunyikan nominal");
    fireEvent.click(eye());
    expect(new Set(shown())).toEqual(new Set([`${MASK}nominal disembunyikan`]));
    expect(eye().getAttribute("aria-label")).toBe("Tampilkan nominal");
    fireEvent.click(eye());
    expect(shown()).toEqual(["Rp 5.000", "Rp 12.500.000", "−Rp 300"]);
  });
  it("An amount that is counting stops at once and does not count again when shown", () => {
    document.documentElement.style.setProperty("--motion-chart-total", "700ms");
    render(<Count value={464000} />);
    act(() => setAmountsHidden(true));
    expect(document.body.innerHTML).not.toMatch(/\d\.\d|data-now/);
    act(() => setAmountsHidden(false));
    expect(screen.getByText("Rp 464.000").hasAttribute("data-now")).toBe(false);
  });
});

describe("The choice is remembered on this device", () => {
  it("Hidden from the very first paint, also after the app was closed", () => {
    localStorage.setItem("kas.sembunyi", "1");
    const first: (string | null)[] = [];
    const Spy = () => { first.push(useMoney().text(5000)); return null; };
    render(<Spy />);
    expect(new Set(first)).toEqual(new Set([MASK]));
  });
  it("A device that refuses to store it: the button still works", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); }, clear: () => undefined });
    render(<><MoneyTitle>Riwayat</MoneyTitle><Amounts of={[5000]} /></>);
    expect(shown()).toEqual(["Rp 5.000"]);
    fireEvent.click(eye());
    expect(shown()[0]).toContain(MASK);
    fireEvent.click(eye());
    expect(shown()).toEqual(["Rp 5.000"]);
  });
});

describe("Charts keep their shape and lose their figures", () => {
  it("No amount in any text or attribute; percentages stay; a long total is not written smaller", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const ui = <>
      <DailyBars days={dailySeries([], "2026-12").map((d) => ({ ...d, expense: d.day * 1000 }))} month="2026-12" />
      <Donut slices={[{ id: "a", name: "Makan", amount: 2_464_000_000, pct: 100 }]} total={2_464_000_000} cats={[]} month="2026-12" />
    </>;
    const { container } = render(ui);
    const size = () => container.querySelector("strong")!.className;
    expect(size()).not.toBe("");
    act(() => setAmountsHidden(true));
    expect(size()).toBe("");
    expect(container.innerHTML).not.toMatch(/\d\.000\b|Rp \d/);
    expect(container.textContent).toContain("100%");
    expect(container.querySelectorAll("rect[class*=bar]").length).toBeGreaterThan(30);
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "Home" });
    expect(container.textContent).toContain(`1 Desember: ${MASK}`);
    expect(slider.getAttribute("aria-valuetext")).toBe("1 Desember: nominal disembunyikan");
  });
});

describe("Typing stays visible", () => {
  it("Only money.tsx, the import, and the scan form write amounts themselves, and only forms use the text that is never hidden", () => {
    const dirs = ["src/components/", "src/components/app/", "src/app/(app)/profil/"];
    const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx")).map((f) => d + f));
    const using = (word: RegExp) => files.filter((f) => word.test(readFileSync(f, "utf8"))).map((f) => f.split("/").at(-1)).sort();
    expect(using(/formatRupiah/)).toEqual(["ImportSheet.tsx", "ScanSheet.tsx", "money.tsx"]);
    expect(using(/\btyped\(/)).toEqual(["CatatBody.tsx", "Count.tsx", "EditSheet.tsx", "PaySheet.tsx", "Projection.tsx", "ScanSheet.tsx", "money.tsx"]);
    expect(using(/toLocaleString|Intl\.Number|`Rp|>Rp [{]/)).toEqual(["ImportSheet.tsx", "money.tsx"]);
  });
});
