import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";
import NotFound from "@/app/not-found";

afterEach(cleanup);

describe("Errors speak gently", () => {
  it("Unexpected error: Indonesian text, Coba lagi calls reset, and the error message is never shown", () => {
    const reset = vi.fn();
    const err = Object.assign(new Error("RAHASIA-uji stack trace"), { digest: "abc123" });
    const { container } = render(<ErrorPage error={err} reset={reset} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ada yang belum berjalan");
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Ke Catat" }).getAttribute("href")).toBe("/");
    expect(container.textContent).not.toMatch(/RAHASIA|stack|abc123/);
  });
  it("Unknown address: gentle text and a link to Catat", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Halamannya tidak ketemu");
    expect(screen.getByRole("link", { name: "Ke Catat" }).getAttribute("href")).toBe("/");
  });
  it("Root layout failure: renders its own document without the error text", () => {
    const err = new Error("RAHASIA-uji");
    const { container } = render(<GlobalError error={err} reset={() => undefined} />, { container: document.documentElement });
    expect(container.textContent).not.toContain("RAHASIA");
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
  });
});
