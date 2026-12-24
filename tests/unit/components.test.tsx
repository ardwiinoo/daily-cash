import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { TabBar, TABS } from "@/components/TabBar";
import { Numpad } from "@/components/Numpad";
import { ACTION_DURATION_MS, ToastProvider, useToast } from "@/components/Toast";

afterEach(cleanup);

describe("Accessible base components", () => {
  it("Button defaults to type=button and can be disabled", () => {
    render(<Button disabled>Simpan</Button>);
    const b = screen.getByRole("button", { name: "Simpan" });
    expect(b).toHaveProperty("type", "button");
    expect(b).toHaveProperty("disabled", true);
  });

  it("Chip is a static label without onClick and a toggle button with it", () => {
    const { rerender } = render(<Chip tone="mint">Gaji</Chip>);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(
      <Chip tone="mint" onClick={() => undefined} pressed>
        Gaji
      </Chip>,
    );
    expect(screen.getByRole("button", { name: "Gaji" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Field links label, hint, and error to the input", () => {
    render(<Field label="Nominal" hint="Dalam rupiah" error="Isi dulu, ya." />);
    const input = screen.getByLabelText("Nominal");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const described = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(described).toHaveLength(2);
    for (const id of described) expect(document.getElementById(id)?.textContent).toBeTruthy();
  });

  it("Field without error has no aria-invalid", () => {
    render(<Field label="Catatan" />);
    expect(screen.getByLabelText("Catatan").getAttribute("aria-invalid")).toBeNull();
  });
});

describe("Five tabs", () => {
  it("renders the five tabs in order with a label and an icon each", () => {
    render(<TabBar current="/" showAll />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
    expect(TABS).toHaveLength(5);
    for (const l of links) expect(l.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("marks only the active tab with aria-current=page", () => {
    render(<TabBar current="/langganan" showAll />);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Langganan"]);
  });

  it("marks Catat only on the root path", () => {
    render(<TabBar current="/" />);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Catat"]);
  });

  it("shows every tab once all five screens exist", () => {
    render(<TabBar current="/" />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
  });

  it("has a labelled navigation landmark", () => {
    render(<TabBar current="/" />);
    expect(screen.getByRole("navigation", { name: "Navigasi utama" })).toBeTruthy();
  });
});

describe("Numpad", () => {
  it("has twelve keys: 1-9, clear, 0, and backspace, each reporting what was pressed", () => {
    const seen: string[] = [];
    render(<Numpad onDigit={(d) => seen.push(String(d))} onBackspace={() => seen.push("<")} onClear={() => seen.push("C")} />);
    const keys = screen.getAllByRole("button");
    expect(keys).toHaveLength(12);
    for (const k of keys) fireEvent.click(k);
    expect(seen).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "<"]);
  });
  it("labels the non-digit keys for screen readers", () => {
    render(<Numpad onDigit={() => undefined} onBackspace={() => undefined} onClear={() => undefined} />);
    expect(screen.getByRole("button", { name: "Hapus satu angka" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hapus semua angka" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Papan angka" })).toBeTruthy();
  });
});

describe("Toast with an action", () => {
  function Demo({ onUndo }: { onUndo: () => void }) {
    const toast = useToast();
    return <button onClick={() => toast("Tersimpan.", { label: "Urungkan", onClick: onUndo })}>buka</button>;
  }
  it("shows an Urungkan button that runs once and closes the toast", () => {
    let n = 0;
    render(
      <ToastProvider>
        <Demo onUndo={() => n++} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("buka"));
    fireEvent.click(screen.getByRole("button", { name: "Urungkan" }));
    expect(n).toBe(1);
    expect(screen.queryByRole("button", { name: "Urungkan" })).toBeNull();
  });
  it("stays for six seconds, then goes away", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Demo onUndo={() => undefined} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("buka"));
    expect(ACTION_DURATION_MS).toBe(6000);
    act(() => void vi.advanceTimersByTime(5900));
    expect(screen.getByRole("button", { name: "Urungkan" })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByRole("button", { name: "Urungkan" })).toBeNull();
    vi.useRealTimers();
  });
});

describe("Offline limits are stated in the UI (tab bar)", () => {
  it("Offline: tapping another tab does not navigate and reports the limit; the current tab is untouched", () => {
    const onOffline = vi.fn();
    render(<TabBar current="/" online={false} onOffline={onOffline} />);
    const other = screen.getByRole("link", { name: "Riwayat" });
    const notPrevented = fireEvent.click(other);
    expect([notPrevented, onOffline.mock.calls.length]).toEqual([false, 1]);
    fireEvent.click(screen.getByRole("link", { name: "Catat" }));
    expect(onOffline.mock.calls.length).toBe(1);
  });
  it("Back online: the click is left to the router", () => {
    const onOffline = vi.fn();
    render(<TabBar current="/" online onOffline={onOffline} />);
    expect(fireEvent.click(screen.getByRole("link", { name: "Riwayat" }))).toBe(true);
    expect(onOffline).not.toHaveBeenCalled();
  });
});
