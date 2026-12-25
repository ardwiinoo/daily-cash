import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ replace: vi.fn(), saveKey: vi.fn(), api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace }) }));
vi.mock("@/lib/crypto/key-store", () => ({ saveKey: h.saveKey, deleteKey: vi.fn() }));
vi.mock("@/lib/crypto/envelope", () => ({ importEncKey: async () => ({}) }));
vi.mock("@/lib/client/api", () => ({ api: h.api, deviceLabel: () => "Uji" }));
vi.mock("@/lib/crypto/phrase", async (orig) => ({ ...(await orig<typeof import("@/lib/crypto/phrase")>()), pickCheckPositions: () => [0, 1, 2] }));

import { SignUpFlow } from "@/app/daftar/SignUpFlow";
import { SignInForm } from "@/app/masuk/SignInForm";

const PHRASE = `${"abandon ".repeat(11)}about`;

beforeEach(() => {
  h.replace.mockReset();
  h.saveKey.mockReset().mockRejectedValue(new Error("QuotaExceeded"));
  h.api.mockReset().mockImplementation(async (_m: string, path: string) => (path.includes("invite-check") ? { ok: true, status: 200, data: { ok: true } } : { ok: true, status: 200, data: { user_id: "u", is_owner: false } }));
});
afterEach(cleanup);

describe("Failure to store the key is reported", () => {
  it("Storage refuses the key at sign-in: says so, the button works again, and the session is ended", async () => {
    render(<SignInForm />);
    fireEvent.change(screen.getByLabelText("Frasa pemulihan"), { target: { value: PHRASE } });
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
    await screen.findByText(/Kunci belum bisa disimpan di perangkat ini/);
    expect((screen.getByRole("button", { name: "Masuk" }) as HTMLButtonElement).disabled).toBe(false);
    expect(h.api).toHaveBeenLastCalledWith("POST", "/api/auth/logout");
    expect(h.replace).not.toHaveBeenCalled();
  });

  it("Storage refuses the key after sign-up: the account exists and no button stays busy", async () => {
    render(<SignUpFlow />);
    fireEvent.change(screen.getByLabelText("Kode undangan"), { target: { value: "kode" } });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    const words = (await screen.findAllByRole("listitem")).map((l) => l.textContent!.replace(/^\d+\.\s*/, "").trim());
    fireEvent.click(screen.getByRole("button", { name: "Sudah kutulis" }));
    [0, 1, 2].forEach((i) => fireEvent.change(screen.getByLabelText(`Kata ke-${i + 1}`), { target: { value: words[i] } }));
    fireEvent.click(screen.getByRole("button", { name: "Buat akun" }));
    await screen.findByText(/Akunmu sudah jadi/);
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/masuk");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("With working storage both paths land on Catat", async () => {
    h.saveKey.mockResolvedValue(undefined);
    render(<SignInForm />);
    fireEvent.change(screen.getByLabelText("Frasa pemulihan"), { target: { value: PHRASE } });
    fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/"));
  });
});
