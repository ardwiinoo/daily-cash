import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Start } from "@/lib/client/bootstrap";

const h = vi.hoisted(() => ({ startApp: vi.fn(), toSignIn: vi.fn() }));
vi.mock("@/lib/client/libs", () => ({ startApp: h.startApp, loadKey: async () => null, indexedDbQueueStore: () => ({ all: async () => [] }), replay: async () => ({ sent: 0, dropped: [], kept: 0 }) }));
vi.mock("@/lib/client/navigate", () => ({ toSignIn: h.toSignIn }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { AppShell } from "@/components/app/AppShell";
import { Screen } from "@/components/app/Screen";
import { screenSource } from "@/components/app/screen-source";

const ready = { kind: "ready", ctx: {}, vault: { subs: [], skips: {} }, pending: 0 } as unknown as Start;
const Body = () => <p>isi layar</p>;
const show = (get: () => Promise<typeof Body> = async () => Body) => render(<AppShell><Screen source={screenSource(get)} skeleton={<p>kerangka</p>} /></AppShell>);
const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  h.startApp.mockReset();
  h.toSignIn.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Loading never hangs", () => {
  it("Shows the screen when the start succeeds, and the limit does not fire later", async () => {
    h.startApp.mockResolvedValue(ready);
    show();
    await flush();
    await flush(30_000);
    expect(screen.getByText("isi layar")).toBeTruthy();
  });

  it("A start that never finishes ends on the error screen before 20 seconds; a late result is ignored", async () => {
    let late: (s: Start) => void = () => undefined;
    h.startApp.mockReturnValue(new Promise<Start>((r) => (late = r)));
    show();
    await flush(17_000);
    expect(screen.queryByRole("heading", { name: "Belum bisa dibuka" })).toBeNull();
    await flush(2_000);
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
    expect(screen.getByText("Kode: waktu")).toBeTruthy();
    late(ready);
    await flush();
    expect(screen.queryByText("isi layar")).toBeNull();
  });

  it("Shows the skeleton until both the start and the screen's code are there", async () => {
    let code: (b: typeof Body) => void = () => undefined;
    h.startApp.mockResolvedValue(ready);
    show(() => new Promise((r) => (code = r)));
    await flush(1_000);
    expect(screen.getByText("kerangka")).toBeTruthy();
    code(Body);
    await flush();
    expect(screen.getByText("isi layar")).toBeTruthy();
    expect(screen.queryByText("kerangka")).toBeNull();
  });

  it("A screen's code that fails or never arrives ends on the error screen", async () => {
    h.startApp.mockResolvedValue(ready);
    for (const get of [async () => Promise.reject(new Error("x")), () => new Promise<typeof Body>(() => undefined)]) {
      show(get);
      await flush(19_000);
      expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
      expect(screen.getByText("Kode: kode")).toBeTruthy();
      cleanup();
    }
  });

  it("Shows the reason and code of a failed step", async () => {
    h.startApp.mockResolvedValue({ kind: "stuck", code: "antrean", problem: "Penyimpanan belum bisa dibuka." });
    show();
    await flush();
    expect(screen.getByText("Penyimpanan belum bisa dibuka.")).toBeTruthy();
    expect(screen.getByText("Kode: antrean")).toBeTruthy();
  });
});

describe("Start failures reveal nothing private", () => {
  it("Error text stays hidden from the screen and the console", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    h.startApp.mockRejectedValue(new Error("RAHASIA-uji"));
    show();
    await flush();
    expect(screen.getByText("Kode: kode")).toBeTruthy();
    expect(document.body.textContent).not.toContain("RAHASIA");
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls.map((c) => c.map(String)))).not.toContain("RAHASIA");
      s.mockRestore();
    }
  });
});

describe("Session without a key returns to sign-in", () => {
  it("Leaves for the sign-in page once, and still shows the error screen if that never happens", async () => {
    h.startApp.mockResolvedValue({ kind: "sign-in", noKey: true });
    show();
    await flush();
    expect(h.toSignIn).toHaveBeenCalledExactlyOnceWith(true);
    await flush(19_000);
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
    expect(h.toSignIn).toHaveBeenCalledTimes(1);
  });
});
