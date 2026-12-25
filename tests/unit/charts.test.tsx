import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Count } from "@/components/app/Count";
import { DailyBars } from "@/components/app/Charts";
import { Meter } from "@/components/app/Meter";
import { dailySeries } from "@/lib/domain/summary";

const rp = (n: number) => `Rp ${n}`;
const motion = (ms: string) => {
  for (const n of ["--motion-chart", "--motion-chart-total"]) document.documentElement.style.setProperty(n, ms);
};
beforeEach(() => {
  vi.useFakeTimers();
  motion("700ms");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Main figures count up", () => {
  it("Exact end value; the text is the final amount all the time, and only the painted digits move", () => {
    render(<Count value={464000} format={rp} />);
    const el = screen.getByText("Rp 464000");
    expect(el.getAttribute("data-now")).toBe("Rp 0");
    act(() => void vi.advanceTimersByTime(300));
    expect(el.textContent).toBe("Rp 464000");
    const mid = Number(el.getAttribute("data-now")!.slice(3));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(464000);
    act(() => void vi.advanceTimersByTime(500));
    expect(el.hasAttribute("data-now")).toBe(false);
  });
  it("A tab without frames still ends on the exact amount", () => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    render(<Count value={5} format={rp} />);
    act(() => void vi.advanceTimersByTime(701));
    expect(screen.getByText("Rp 5").hasAttribute("data-now")).toBe(false);
  });
  it("Same figures again: nothing moves; a new amount counts from the old one", () => {
    const { rerender } = render(<Count value={100} format={rp} />);
    act(() => void vi.advanceTimersByTime(800));
    rerender(<Count value={100} format={rp} />);
    expect(screen.getByText("Rp 100").hasAttribute("data-now")).toBe(false);
    rerender(<Count value={300} format={rp} />);
    expect(screen.getByText("Rp 300").getAttribute("data-now")).toBe("Rp 100");
  });
  it("Reduced motion shows the final state: no counting", () => {
    motion("0ms");
    render(<Count value={464000} format={rp} />);
    expect(screen.getByText("Rp 464000").hasAttribute("data-now")).toBe(false);
  });
});

describe("Charts draw themselves once in view", () => {
  it("Visibility cannot be observed: the final state is shown", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<DailyBars days={dailySeries([], "2026-12").map((d) => ({ ...d, expense: d.day }))} month="2026-12" />);
    expect(screen.getByRole("slider").getAttribute("data-phase")).toBe("still");
  });
});

describe("Target progress follows the same motion", () => {
  it("Over the target: the bar is full, not longer, and keeps its name and value", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<Meter value={105000} max={100000} label="Terpakai dari target bulanan" />);
    const m = screen.getByRole("progressbar", { name: "Terpakai dari target bulanan" });
    expect([m.getAttribute("aria-valuenow"), m.getAttribute("aria-valuemax")]).toEqual(["100000", "100000"]);
    expect((m.firstElementChild as HTMLElement).style.getPropertyValue("--rest")).toBe("0%");
  });
});
