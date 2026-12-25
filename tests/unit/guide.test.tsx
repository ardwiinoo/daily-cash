import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GuideSheet, INSTALL, STEPS } from "@/components/app/GuideSheet";
import { closeGuide, sendGuideClosed } from "@/lib/client/guide";
import type { Http } from "@/lib/client/ctx";
import { memoryQueueStore } from "@/lib/client/queue-store";
import { mutateVault } from "@/lib/client/vault";
import { importEncKey } from "@/lib/crypto/envelope";
import { guideSeen, withGuideSeen } from "@/lib/domain/guide";
import { defaultVault, parseVault, type VaultContent } from "@/lib/domain/vault-model";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** One account on a fake server; `before` runs once ahead of the first write. */
async function account(before?: () => Promise<void>) {
  const key = await importEncKey(new Uint8Array(32).fill(7));
  let row: { version: number; blob: string } | null = null;
  let online = true;
  const http = (async (method: string, _path: string, body?: unknown) => {
    if (!online) return { ok: false, status: 0, error: "network" };
    if (method === "GET") return row ? { ok: true, status: 200, data: row } : { ok: false, status: 404, error: "not_found" };
    const hook = before;
    before = undefined;
    await hook?.();
    const b = body as { expected_version: number; blob: string };
    if (b.expected_version !== (row?.version ?? 0)) return { ok: false, status: 409, error: "version_conflict" };
    row = { version: b.expected_version + 1, blob: b.blob };
    return { ok: true, status: 200, data: { version: row.version } };
  }) as Http;
  const ctx = { http, key, userId: "00000000-0000-4000-8000-000000000001" };
  const change = (fn: (v: VaultContent) => { ok: true; value: VaultContent }) => mutateVault(ctx, fn);
  const read = async () => {
    const r = await change((v) => ({ ok: true, value: v }));
    return r.ok ? r.state.content : null;
  };
  return { change, read, go: (on: boolean) => (online = on), arm: (fn: () => Promise<void>) => (before = fn) };
}

describe("The seen state is private", () => {
  it("Is kept in the vault's preferences and survives reading; other preferences stay", () => {
    const v = { ...defaultVault(), prefs: { lain: 1 } };
    expect(guideSeen(v)).toBe(false);
    expect(guideSeen(null)).toBe(false);
    const seen = parseVault(JSON.parse(JSON.stringify(withGuideSeen(v))));
    expect(guideSeen(seen)).toBe(true);
    expect(seen?.prefs).toEqual({ lain: 1, guideSeen: true });
    expect(v.prefs).toEqual({ lain: 1 });
  });

  it("Other settings are kept: a category change on another device at the same moment is not lost", async () => {
    const a = await account();
    await a.read();
    a.arm(async () => void (await a.change((v) => ({ ok: true, value: { ...v, name: "dari perangkat lain" } }))));
    await closeGuide(a.change, memoryQueueStore());
    const v = await a.read();
    expect(guideSeen(v)).toBe(true);
    expect(v?.name).toBe("dari perangkat lain");
  });
});

describe("The seen state survives being offline", () => {
  it("Closed offline: remembered on the device, written once a connection is back, then the marker goes", async () => {
    const a = await account();
    const store = memoryQueueStore();
    await a.read();
    a.go(false);
    await closeGuide(a.change, store);
    expect(await store.guideClosed()).toBe(true);
    a.go(true);
    await sendGuideClosed(a.change, store);
    expect(guideSeen(await a.read())).toBe(true);
    expect(await store.guideClosed()).toBe(false);
  });

  it("Nothing is written without a marker, and clearing the account's local data removes it", async () => {
    const store = memoryQueueStore();
    const change = vi.fn();
    await sendGuideClosed(change, store);
    expect(change).not.toHaveBeenCalled();
    await store.setGuideClosed(true);
    await store.clear();
    expect(await store.guideClosed()).toBe(false);
  });
});

describe("Four steps explain the essentials", () => {
  beforeAll(() => {
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const next = () => fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));

  it("Contents: titles in order, the step in words, focus on each title, at most 40 words", () => {
    render(<GuideSheet onClose={() => undefined} />);
    ["Catat dalam beberapa ketukan", "Langganan tidak langsung memotong", "Target dan jatah harian", "Jaga frasamu"].forEach((title, i) => {
      expect(document.activeElement?.textContent).toBe(title);
      expect(screen.getByText(`Langkah ${i + 1} dari 4`)).toBeTruthy();
      if (i < 3) next();
    });
    expect(STEPS).toHaveLength(4);
    STEPS.forEach((s, i) => expect(words(s.text) + (i === 3 ? words(INSTALL) : 0), s.title).toBeLessThanOrEqual(40));
    expect(document.querySelectorAll("svg:not([aria-hidden=true])")).toHaveLength(0);
  });

  it("The phrase step is honest and has no field", () => {
    render(<GuideSheet onClose={() => undefined} />);
    next(); next(); next();
    expect(screen.getByText(/tidak ada yang bisa mengembalikan datanya/)).toBeTruthy();
    expect(document.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  it("Installing: the hint names Android and iPhone in a tab, and is absent when already installed", () => {
    render(<GuideSheet onClose={() => undefined} />);
    next(); next(); next();
    expect(screen.getByText(/Android.*iPhone/)).toBeTruthy();
    cleanup();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(display-mode: standalone)" }));
    render(<GuideSheet onClose={() => undefined} />);
    next(); next(); next();
    expect(screen.queryByText(/Android/)).toBeNull();
  });

  it("The guide can be left at any time: Lewati on steps 1 to 3, Kembali from step 2, Mulai mencatat at the end", () => {
    const closed = vi.fn();
    render(<GuideSheet onClose={closed} />);
    expect(screen.queryByRole("button", { name: "Kembali" })).toBeNull();
    for (let i = 0; i < 3; i++) {
      expect(screen.getByRole("button", { name: "Lewati" })).toBeTruthy();
      next();
    }
    expect(screen.queryByRole("button", { name: "Lewati" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    expect(screen.getByText("Langkah 3 dari 4")).toBeTruthy();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Mulai mencatat" }));
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
