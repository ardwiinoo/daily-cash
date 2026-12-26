import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatatBody } from "@/components/app/CatatBody";
import { ToastProvider } from "@/components/Toast";
import { defaultVault } from "@/lib/domain/vault-model";

const app = vi.hoisted(() => ({ scan: false, vault: null as unknown, ctx: {}, online: true, pending: 0, status: "ready", store: { all: async () => [] }, changeVault: vi.fn(), save: vi.fn(), syncNow: vi.fn() }));
vi.mock("@/components/app/AppProvider", () => ({ useApp: () => app }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/" }));
vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
app.vault = defaultVault();
afterEach(cleanup);

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const opened = () => screen.getAllByRole("button").filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.textContent);
const show = () => render(<ToastProvider><CatatBody /></ToastProvider>);

describe("Choices on Catat unfold in place", () => {
  it("One at a time, and each button names the part it controls", () => {
    show();
    expect(opened()).toEqual([]);
    for (const name of [/^Tanggal:/, /^Semua/, "Tambah catatan"]) {
      fireEvent.click(button(name));
      expect(opened()).toHaveLength(1);
      const on = screen.getAllByRole("button").find((b) => b.getAttribute("aria-expanded") === "true")!;
      expect(document.getElementById(on.getAttribute("aria-controls")!)).not.toBeNull();
    }
    fireEvent.click(button("Tambah catatan"));
    expect(opened()).toEqual([]);
  });

  it("Nothing typed is lost, and the first row does not move when it unfolds", () => {
    show();
    fireEvent.click(button("4"));
    fireEvent.click(button("Tambah catatan"));
    fireEvent.change(screen.getByLabelText("Catatan (boleh kosong)"), { target: { value: "bakso" } });
    fireEvent.click(button(/^Tanggal:/));
    const names = () => [...screen.getByRole("group", { name: "Kategori" }).querySelectorAll("button")].map((b) => b.textContent);
    expect(names()).toEqual(["Makan", "Transport", "Belanja", "Semua kategori"]);
    fireEvent.click(button(/^Semua/));
    expect(names()).toEqual(["Makan", "Transport", "Belanja", "Tutup kategori", "Tagihan", "Hiburan", "Kesehatan", "Lainnya", "Kelola kategori"]);
    fireEvent.click(button("Kesehatan"));
    expect(names()).toEqual(["Makan", "Transport", "Kesehatan", "Semua kategori"]);
    expect(document.activeElement?.textContent).toBe("Semua kategori");
    expect(button(/^Catatan:\s*bakso$/)).toBeTruthy();
    expect(screen.getByTestId("amount").textContent).toContain("Rp 4");
  });
});
