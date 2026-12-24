// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { deviceLabel, keyToBytes } from "@/lib/client/push";

const source = readFileSync("public/sw.js", "utf8");

function load(clientsList: unknown[] = []) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; opts: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const focused = vi.fn();
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    registration: { showNotification: async (title: string, opts: Record<string, unknown>) => void shown.push({ title, opts }) },
    clients: { matchAll: async () => clientsList.map((c) => ({ ...(c as object), focus: focused })), openWindow: async (u: string) => void opened.push(u) },
  };
  new Function("self", source)(self);
  return { handlers, shown, opened, focused };
}
const evt = (data?: unknown) => {
  const waits: Promise<unknown>[] = [];
  return { e: { data: data === undefined ? null : { json: () => data }, waitUntil: (p: Promise<unknown>) => waits.push(p), notification: { close: vi.fn() } }, done: () => Promise.all(waits) };
};

describe("Push worker does not cache anything", () => {
  it("No fetch handler and no Cache Storage in the worker source", () => {
    const w = load();
    expect(Object.keys(w.handlers).sort()).toEqual(["notificationclick", "push"]);
    expect(source).not.toMatch(/caches|cache\.|addEventListener\(\s*["']fetch/);
  });
  it("Push shows the fixed text when the payload is missing or broken", async () => {
    const w = load();
    const a = evt({ title: "Kas Harian", body: "Sudah mencatat hari ini? Satu menit cukup.", url: "/" });
    w.handlers.push(a.e);
    await a.done();
    const b = evt();
    w.handlers.push(b.e);
    await b.done();
    expect(w.shown.map((s) => [s.title, s.opts.body])).toEqual([
      ["Kas Harian", "Sudah mencatat hari ini? Satu menit cukup."],
      ["Kas Harian", "Sudah mencatat hari ini? Satu menit cukup."],
    ]);
  });
  it("Tapping focuses an open window, otherwise opens the app root (the payload url is ignored)", async () => {
    const withWindow = load([{}]);
    const e1 = evt();
    withWindow.handlers.notificationclick(e1.e);
    await e1.done();
    expect([withWindow.focused.mock.calls.length, withWindow.opened]).toEqual([1, []]);
    const none = load([]);
    const e2 = evt();
    none.handlers.notificationclick(e2.e);
    await e2.done();
    expect(none.opened).toEqual(["/"]);
  });
});

describe("Devices subscribe only on a user action (client helpers)", () => {
  it("keyToBytes decodes a base64url public key", () => {
    expect(Array.from(keyToBytes("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(keyToBytes("-_8"))).toEqual([251, 255]);
  });
  it("deviceLabel is short and readable", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17 Safari/604.1")).toBe("iPhone/iPad · Safari");
    expect(deviceLabel("???")).toBe("Perangkat · Peramban");
  });
});
