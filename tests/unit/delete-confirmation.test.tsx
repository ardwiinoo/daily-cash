import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteQuestion } from "@/components/app/DeleteQuestion";

vi.mock("@/components/LazySheet", async () => ({ LazySheet: (await import("@/components/Sheet")).default }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ask = (onYes: () => Promise<string | void> = async () => undefined) => {
  const yes = vi.fn(onYes);
  const onClose = vi.fn();
  render(<DeleteQuestion title="Hapus Netflix?" onYes={yes} onClose={onClose}><p>Tetap ada di Riwayat.</p></DeleteQuestion>);
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  return { yes, onClose, button };
};

describe("Every delete asks first", () => {
  it("Focus starts on Tidak jadi, which is described by what will happen and changes nothing", () => {
    const { yes, onClose, button } = ask();
    expect(document.activeElement).toBe(button("Tidak jadi"));
    expect(document.getElementById(button("Tidak jadi").getAttribute("aria-describedby")!)!.textContent).toBe("Tetap ada di Riwayat.");
    fireEvent.click(button("Tidak jadi"));
    expect([yes.mock.calls.length, onClose.mock.calls.length]).toEqual([0, 1]);
  });
  it("Pressed twice: Hapus is asleep for a moment, then deletes once", async () => {
    const { yes, button } = ask(() => new Promise(() => undefined));
    fireEvent.click(button("Hapus"));
    expect(yes).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(400));
    fireEvent.click(button("Hapus"));
    fireEvent.click(button("Hapus"));
    expect(yes).toHaveBeenCalledTimes(1);
  });
  it("It did not work: says why and stays open", async () => {
    const { onClose, button } = ask(async () => "Butuh koneksi.");
    act(() => void vi.advanceTimersByTime(400));
    await act(async () => fireEvent.click(button("Hapus")));
    expect(screen.getByRole("alert").textContent).toBe("Butuh koneksi.");
    expect(onClose).not.toHaveBeenCalled();
  });
  it("No path around the question: the code that deletes is only used where it is asked, or to undo", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name).replaceAll("\\", "/")]));
    const using = (word: string) => files("src/components").filter((f) => readFileSync(f, "utf8").includes(word)).map((f) => f.split("/").at(-1)).sort();
    expect(using('kind: "delete"')).toEqual(["RemoveEntry.tsx", "useSaveEntry.ts"]);
    expect(using("deleteSub(")).toEqual(["RemoveSub.tsx"]);
    expect(using("undoPaid(")).toEqual(["LanggananBody.tsx", "PaySheet.tsx"]);
  });
});
