import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const checkInvite = vi.fn();
const generatePhrase = vi.fn(() => "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas duabelas");

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/client/auth", () => ({ checkInvite: (i: string) => checkInvite(i), signUp: vi.fn() }));
vi.mock("@/lib/crypto/phrase", () => ({
  loadWordlist: async () => [],
  generatePhrase: () => generatePhrase(),
  normalizePhrase: (s: string) => s,
  pickCheckPositions: () => [0, 1, 2],
}));

import { SignUpFlow } from "@/app/daftar/SignUpFlow";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function submit(code: string) {
  render(<SignUpFlow />);
  fireEvent.change(screen.getByLabelText("Kode undangan"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
}

describe("Invite pre-check before the phrase", () => {
  it("Wrong code stops before the phrase: gentle error on the same step, no phrase generated", async () => {
    checkInvite.mockResolvedValue("invalid");
    await submit("asal-asalan");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Kode undangan tidak bisa dipakai"));
    expect(generatePhrase).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Frasa pemulihan" })).toBeNull();
  });

  it("Limited and offline checks also stay on the invite step with their own gentle message", async () => {
    checkInvite.mockResolvedValue("limited");
    await submit("x");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Terlalu banyak percobaan"));
    cleanup();
    checkInvite.mockResolvedValue("network");
    await submit("x");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Belum bisa memeriksa kode"));
    expect(generatePhrase).not.toHaveBeenCalled();
  });

  it("Valid code continues to the phrase", async () => {
    checkInvite.mockResolvedValue("ok");
    await submit("kode-benar");
    await waitFor(() => expect(screen.getByRole("list", { name: "Frasa pemulihan" })).toBeTruthy());
    expect(generatePhrase).toHaveBeenCalledTimes(1);
  });
});
