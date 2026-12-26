import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileBody } from "@/app/(app)/profil/ProfileBody";
import { CatatBody } from "@/components/app/CatatBody";
import { CatatSkeleton } from "@/components/app/Skeletons";
import { ToastProvider } from "@/components/Toast";
import { defaultVault } from "@/lib/domain/vault-model";

const app = vi.hoisted(() => ({ scan: false, vault: null as unknown, ctx: {}, online: true, pending: 0, status: "ready", store: { all: async () => [] }, changeVault: vi.fn(), save: vi.fn(), syncNow: vi.fn() }));
vi.mock("@/components/app/AppProvider", () => ({ useApp: () => app }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/" }));
vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
app.vault = defaultVault();
afterEach(cleanup);

describe("The entry point does not crowd Catat", () => {
  it("Switched off: no button, no shape for it, and the rest of Catat is there", () => {
    app.scan = false;
    render(<ToastProvider><CatatBody /></ToastProvider>);
    expect(screen.queryByRole("button", { name: "Pindai struk" })).toBeNull();
    expect(screen.getByRole("group", { name: "Papan angka" })).toBeTruthy();
    cleanup();
    expect(render(<CatatSkeleton />).container.textContent).not.toContain("Pindai");
    expect(render(<CatatSkeleton scan />).container.textContent).toContain("Pindai");
  });
  it("Switched on: one button with visible text and a full name", () => {
    app.scan = true;
    render(<ToastProvider><CatatBody /></ToastProvider>);
    expect(screen.getByRole("button", { name: "Pindai struk" }).textContent).toBe("Pindai");
  });
});

describe("Account screens in Indonesian", () => {
  it("Scanning is named as the exception, only when it is enabled", () => {
    for (const on of [true, false]) {
      app.scan = on;
      render(<ToastProvider><ProfileBody /></ToastProvider>);
      expect(screen.queryAllByText(/satu-satunya pengecualian dari enkripsi/)).toHaveLength(on ? 1 : 0);
      expect(screen.queryAllByRole("switch", { name: "Izinkan pindai struk" })).toHaveLength(on ? 1 : 0);
      cleanup();
    }
  });
});
