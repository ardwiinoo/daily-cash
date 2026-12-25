import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PHRASE = "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas duabelas";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/client/auth", () => ({ checkInvite: async () => "ok", signUp: vi.fn() }));
vi.mock("@/lib/crypto/phrase", () => ({
  loadWordlist: async () => [],
  generatePhrase: () => PHRASE,
  normalizePhrase: (s: string) => s,
  pickCheckPositions: () => [0, 1, 2],
}));

import { SignUpFlow } from "@/app/daftar/SignUpFlow";

const writeText = vi.fn();

function setClipboard(impl: unknown) {
  Object.defineProperty(navigator, "clipboard", { value: impl, configurable: true });
}

async function toPhraseStep() {
  render(<SignUpFlow />);
  fireEvent.change(screen.getByLabelText("Kode undangan"), { target: { value: "kode" } });
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await screen.findByRole("list", { name: "Frasa pemulihan" });
}

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  setClipboard({ writeText });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Copying the recovery phrase", () => {
  it("Nothing is copied by itself: the phrase step never writes the clipboard", async () => {
    await toPhraseStep();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("Copy puts the 12 words on the clipboard, joined by single spaces, with a confirmation note", async () => {
    await toPhraseStep();
    fireEvent.click(screen.getByRole("button", { name: "Salin frasa" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Frasa disalin"));
    expect(writeText).toHaveBeenCalledWith(PHRASE);
    expect(PHRASE.split(" ")).toHaveLength(12);
  });

  it("Clipboard is cleared 60 seconds after copying while the phrase step is still shown", async () => {
    await toPhraseStep();
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salin frasa" }));
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(59_000);
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(writeText).toHaveBeenLastCalledWith("");
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it("Clipboard is cleared when leaving the phrase step after copying, and not cleared if nothing was copied", async () => {
    await toPhraseStep();
    fireEvent.click(screen.getByRole("button", { name: "Sudah kutulis" }));
    expect(writeText).not.toHaveBeenCalled();
    cleanup();
    await toPhraseStep();
    fireEvent.click(screen.getByRole("button", { name: "Salin frasa" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Sudah kutulis" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(""));
  });

  it("Clipboard unavailable or refusing shows a gentle message and no error screen", async () => {
    setClipboard(undefined);
    await toPhraseStep();
    fireEvent.click(screen.getByRole("button", { name: "Salin frasa" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Tulis saja di kertas"));
    cleanup();
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("ditolak")) });
    await toPhraseStep();
    fireEvent.click(screen.getByRole("button", { name: "Salin frasa" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Tulis saja di kertas"));
    expect(screen.getByRole("list", { name: "Frasa pemulihan" })).toBeTruthy();
  });
});
