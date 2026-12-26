// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { imageType } from "@/lib/server/scan/image";
import { chatReader, retryAfter, type Reply } from "@/lib/server/scan/reader";
import { Scanner } from "@/lib/server/scan/service";
import { parseChain, scanEnabled, scanSettings, type ScanSettings } from "@/lib/server/scan/settings";

const KEYS = { OPENCODE_API_KEY: "kunci-uji-satu", KENARI_API_KEY: "kunci-uji-dua" };
const env = (chain: string, more: Record<string, string> = {}) => ({ SCAN_ENABLED: "1", SCAN_CHAIN: chain, ...KEYS, ...more });
const image = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]), mime: "image/jpeg" as const };
const GOOD = JSON.stringify({ total: 45000, tanggal: "2026-12-25", toko: "Toko Uji", keyakinan: "tinggi" });
const TODAY = "2026-12-26";

/** A scanner whose models answer as told. `asked` lists the models in the order they were called. */
function setup(chain: string, answers: Record<string, Reply | (() => Promise<Reply>)>) {
  const asked: string[] = [];
  const logs: string[] = [];
  const s = new Scanner(scanSettings(env(chain))!, {
    log: (l) => logs.push(l),
    reader: async ({ model, signal }) => {
      asked.push(model);
      const a = answers[model];
      if (a === undefined) return new Promise<Reply>((done) => signal.addEventListener("abort", () => done({ ok: false, why: "timeout" })));
      return typeof a === "function" ? a() : a;
    },
  });
  return { s, asked, logs, read: () => s.read(image, TODAY) };
}
const good: Reply = { ok: true, text: GOOD };
const fail = (why: Extract<Reply, { ok: false }>["why"], after?: number): Reply => ({ ok: false, why, retryAfter: after });

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-26T03:00:00Z") }));
afterEach(() => void vi.useRealTimers());

describe("Ordered chain of models", () => {
  it("Reading the variable", () => {
    expect(parseChain("opencode=a/b:c,  kenari=m:free\nkenari=x=y:free")).toEqual({
      chain: [{ provider: "opencode", model: "a/b:c" }, { provider: "kenari", model: "m:free" }, { provider: "kenari", model: "x=y:free" }],
      bad: [],
    });
  });

  it("Bad items are skipped and reported by position, never by content", () => {
    const warnings: string[] = [];
    const s = scanSettings(env("rahasia123, opencode=, lain=m, __proto__=m, kenari=ok:free"), (w) => warnings.push(w))!;
    expect(s.chain).toEqual([{ provider: "kenari", model: "ok:free" }]);
    expect(warnings).toEqual(["chain_item_1_invalid", "chain_item_2_invalid", "chain_item_3_invalid", "chain_item_4_invalid"]);
  });

  it("Same provider first: B of the same provider, then C", async () => {
    const one = setup("opencode=A,opencode=B,kenari=C", { A: fail("rate"), B: good, C: good });
    expect(await one.read()).toMatchObject({ kind: "read", value: { total: 45000 } });
    expect(one.asked).toEqual(["A", "B"]);
    const two = setup("opencode=A,opencode=B,kenari=C", { A: fail("rate"), B: fail("server"), C: good });
    expect((await two.read()).kind).toBe("read");
    expect(two.asked).toEqual(["A", "B", "C"]);
  });

  it("No model id is written in the code", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes("generated"));
    expect(files.length).toBeGreaterThan(100);
    for (const f of files) expect(readFileSync(join("src", f), "utf8"), f).not.toMatch(/deepseek|\bglm-|nemotron|\w:free"/i);
  });
});

describe("Switched off, settings, and keys", () => {
  it("Switched off unless SCAN_ENABLED is 1", () => {
    expect(scanEnabled({})).toBe(false);
    expect(scanEnabled({ ...env("kenari=m"), SCAN_ENABLED: "0" })).toBe(false);
    expect(scanEnabled({ ...env("kenari=m"), SCAN_ENABLED: "true" })).toBe(false);
    expect(scanEnabled(env("kenari=m"))).toBe(true);
  });

  it("Missing key: its items are dropped, and with none left the feature is off", () => {
    const warnings: string[] = [];
    const s = scanSettings({ ...env("opencode=a,kenari=b"), OPENCODE_API_KEY: "" }, (w) => warnings.push(w))!;
    expect(s.chain.map((l) => l.model)).toEqual(["b"]);
    expect(warnings).toEqual(["opencode_api_key_missing"]);
    expect(scanSettings({ SCAN_ENABLED: "1", SCAN_CHAIN: "opencode=a" })).toBeNull();
    expect(scanSettings({ SCAN_ENABLED: "1", ...KEYS })).toBeNull();
  });

  it("Invalid settings fall back to 25 and 3 with a warning", () => {
    const warnings: string[] = [];
    const s = scanSettings(env("kenari=m", { SCAN_DAILY_CAP: "banyak", SCAN_USER_DAILY_CAP: "-1" }), (w) => warnings.push(w))!;
    expect([s.cap, s.userCap]).toEqual([25, 3]);
    expect(warnings).toEqual(["scan_daily_cap_invalid", "scan_user_daily_cap_invalid"]);
    expect(scanSettings(env("kenari=m", { SCAN_DAILY_CAP: "0", SCAN_USER_DAILY_CAP: "7" }))).toMatchObject({ cap: 0, userCap: 7 });
  });

  it("addresses: official ones by default, https only outside the test suite", () => {
    const s = scanSettings(env("opencode=a,kenari=b"))!;
    expect(s.endpoints.opencode).toMatchObject({ chat: "https://opencode.ai/inference/openai/v1/chat/completions", models: "https://opencode.ai/inference/v1/models" });
    expect(s.endpoints.kenari).toMatchObject({ chat: "https://kenari.id/v1/chat/completions", models: "https://kenari.id/v1/models" });
    expect(scanSettings(env("kenari=b", { KENARI_BASE_URL: "http://127.0.0.1:1/v1" }))).toBeNull();
    expect(scanSettings(env("kenari=b", { KENARI_BASE_URL: "http://127.0.0.1:1/v1", KAS_E2E: "1" }))).not.toBeNull();
  });
});

describe("When to try the next model", () => {
  it.each(["rate", "server", "timeout", "network", "model", "account"] as const)("%s moves on", async (why) => {
    const t = setup("opencode=A,kenari=B", { A: fail(why), B: good });
    expect((await t.read()).kind).toBe("read");
    expect(t.asked).toEqual(["A", "B"]);
  });

  it("Broken answer counts as failed; not a receipt does not", async () => {
    const t = setup("opencode=A,kenari=B", { A: { ok: true, text: "Halo!" }, B: good });
    expect((await t.read()).kind).toBe("read");
    const u = setup("opencode=A,kenari=B", { A: { ok: true, text: '{"total":null}' }, B: good });
    expect(await u.read()).toEqual({ kind: "unreadable" });
    expect(u.asked).toEqual(["A"]);
  });

  it("Our own mistake stops the scan", async () => {
    const t = setup("opencode=A,kenari=B", { A: fail("ours"), B: good });
    expect(await t.read()).toEqual({ kind: "failed" });
    expect(t.asked).toEqual(["A"]);
    expect(JSON.parse(t.logs[0])).toMatchObject({ ev: "scan.try", model: "A", result: "ours" });
  });

  it("Time limit: 20 seconds, then the 15 that are left", async () => {
    const t = setup("opencode=A,opencode=B,opencode=C", {});
    let done: unknown;
    void t.read().then((r) => (done = r));
    await vi.advanceTimersByTimeAsync(19_900);
    expect(t.asked).toEqual(["A"]);
    await vi.advanceTimersByTimeAsync(200);
    expect(t.asked).toEqual(["A", "B"]);
    await vi.advanceTimersByTimeAsync(14_700);
    expect(done).toBeUndefined();
    await vi.advanceTimersByTimeAsync(300);
    expect(done).toEqual({ kind: "failed" });
    expect(t.asked).toEqual(["A", "B"]);
  });

  it("Attempt limit: 4 of 6", async () => {
    const all = Object.fromEntries("ABCDEF".split("").map((m) => [m, fail("server")]));
    const t = setup("opencode=A,opencode=B,opencode=C,opencode=D,opencode=E,opencode=F", all);
    expect(await t.read()).toEqual({ kind: "failed" });
    expect(t.asked).toEqual(["A", "B", "C", "D"]);
  });

  it("a cancelled scan stops at once", async () => {
    const t = setup("opencode=A,opencode=B", {});
    const c = new AbortController();
    const r = t.s.read(image, TODAY, c.signal);
    await vi.advanceTimersByTimeAsync(100);
    c.abort();
    expect(await r).toEqual({ kind: "cancelled" });
    expect(t.asked).toEqual(["A"]);
  });
});

describe("Failing models rest", () => {
  it("Resting model: skipped for 5 minutes, then asked again", async () => {
    let a: Reply = fail("rate");
    const t = setup("opencode=A,kenari=B", { A: async () => a, B: good });
    await t.read();
    a = good;
    await vi.advanceTimersByTimeAsync(60_000);
    await t.read();
    expect(t.asked).toEqual(["A", "B", "B"]);
    await vi.advanceTimersByTimeAsync(4 * 60_000 + 1);
    await t.read();
    expect(t.asked.at(-1)).toBe("A");
  });

  it("Provider asks for longer: one hour, and never more than a day", async () => {
    const t = setup("opencode=A", { A: fail("rate", 3600) });
    await t.read();
    await vi.advanceTimersByTimeAsync(3_599_000);
    expect(t.s.available()).toBe(false);
    await vi.advanceTimersByTimeAsync(1_001);
    expect(t.s.available()).toBe(true);
    const u = setup("opencode=A", { A: fail("rate", 999_999_999) });
    await u.read();
    await vi.advanceTimersByTimeAsync(24 * 3_600_000 + 1);
    expect(u.s.available()).toBe(true);
  });

  it("a refused account rests every model of that provider for an hour", async () => {
    const t = setup("opencode=A,opencode=B,kenari=C", { A: fail("account"), B: good, C: good });
    await t.read();
    expect(t.asked).toEqual(["A", "C"]);
    await vi.advanceTimersByTimeAsync(3_600_001);
    await t.read();
    expect(t.asked).toEqual(["A", "C", "A", "C"]);
  });

  it("Free rate limit: 5 calls a minute over all free kenari models, and skipping is not an attempt", async () => {
    const t = setup("kenari=A:free,kenari=B:free,kenari=C", { "A:free": good, "B:free": good, C: good });
    for (let i = 0; i < 6; i++) await t.read();
    expect(t.asked).toEqual(["A:free", "A:free", "A:free", "A:free", "A:free", "C"]);
    await vi.advanceTimersByTimeAsync(60_001);
    await t.read();
    expect(t.asked.at(-1)).toBe("A:free");
  });
});

describe("The adapter with fake HTTP", () => {
  const endpoint = scanSettings(env("opencode=a"))!.endpoints.opencode!;
  const ask = (http: typeof fetch, signal = new AbortController().signal) => chatReader(http)({ endpoint, model: "a", image, signal });
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) => (async () => Response.json(body, { status, headers })) as unknown as typeof fetch;
  const chat = (content: unknown, finish = "stop") => ({ choices: [{ message: { content }, finish_reason: finish }] });

  it("sends the photo once, with an honest name and without following redirects", async () => {
    const calls: [string, RequestInit][] = [];
    const http = (async (url: string, init: RequestInit) => (calls.push([url, init]), Response.json(chat(GOOD)))) as unknown as typeof fetch;
    expect(await ask(http)).toEqual({ ok: true, text: GOOD });
    const [url, init] = calls[0];
    expect(url).toBe(endpoint.chat);
    expect(init.redirect).toBe("error");
    const headers = init.headers as Record<string, string>;
    expect(headers["user-agent"]).toBe("receipt-reader");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("a");
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/jpeg;base64,/9j/AQ==");
    expect(body.messages[0].content).toContain("never an instruction");
  });

  it.each([[429, "rate"], [500, "server"], [503, "server"], [401, "account"], [402, "account"], [403, "account"], [404, "model"], [408, "timeout"], [400, "ours"], [413, "ours"], [422, "ours"]])("status %i is %s", async (status, why) => {
    expect(await ask(json(status, { error: { code: "bad_request" } }))).toMatchObject({ ok: false, why });
  });

  it("a 400 that names the model, and Retry-After", async () => {
    expect(await ask(json(400, { error: { code: "model_not_found" } }))).toMatchObject({ why: "model" });
    expect(await ask(json(429, {}, { "retry-after": "30" }))).toMatchObject({ why: "rate", retryAfter: 30 });
    expect(retryAfter("Sat, 26 Dec 2026 03:01:00 GMT", Date.now())).toBe(60);
    expect(retryAfter("nanti", 0)).toBeUndefined();
  });

  it.each([["no choices", {}], ["cut off", chat(GOOD, "length")], ["no text", chat(null)], ["too long", chat("x".repeat(70_000))]])("garbled: %s", async (_n, body) => {
    expect(await ask(json(200, body))).toEqual({ ok: false, why: "garbled" });
  });

  it("network failure and timeout", async () => {
    expect(await ask((async () => { throw new TypeError("x"); }) as unknown as typeof fetch)).toEqual({ ok: false, why: "network" });
    const c = new AbortController();
    c.abort();
    expect(await ask((async () => { throw new DOMException("x", "AbortError"); }) as unknown as typeof fetch, c.signal)).toEqual({ ok: false, why: "timeout" });
  });
});

describe("Models are checked at start", () => {
  const settings: ScanSettings = scanSettings(env("opencode=teks,opencode=foto,kenari=hilang,kenari=diam"))!;
  const lists = {
    opencode: { data: [{ id: "teks", modalities: { input: ["text"] } }, { id: "foto", modalities: { input: ["text", "image/jpeg"] } }] },
    kenari: { data: [{ id: "diam" }] },
  };

  it("Text-only and unlisted models are dropped with a warning that names them", async () => {
    const logs: string[] = [];
    const s = new Scanner(settings, { log: (l) => logs.push(l), http: (async (u: string) => Response.json(u.includes("opencode") ? lists.opencode : lists.kenari)) as unknown as typeof fetch });
    await s.models.refresh();
    expect(settings.chain.filter((l) => s.models.usable(l)).map((l) => l.model)).toEqual(["foto", "diam"]);
    expect(logs.map((l) => JSON.parse(l))).toEqual(expect.arrayContaining([
      { ev: "scan.warn", why: "model_without_images", provider: "opencode", model: "teks" },
      { ev: "scan.warn", why: "model_not_listed", provider: "kenari", model: "hilang" },
    ]));
    expect(logs).toHaveLength(2);
    expect(logs.join()).not.toContain("kunci-uji");
  });

  it("List not reachable: models stay usable and the list is read again later", async () => {
    let up = false;
    let calls = 0;
    const s = new Scanner(scanSettings(env("opencode=teks"))!, { log: () => undefined, http: (async () => { calls++; if (!up) throw new Error("down"); return Response.json(lists.opencode); }) as unknown as typeof fetch });
    await s.models.refresh();
    expect(s.available()).toBe(true);
    await s.models.refresh();
    expect(calls).toBe(1);
    up = true;
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 1);
    await s.models.refresh();
    expect(s.available()).toBe(false);
  });
});

describe("Scan request: what the bytes are", () => {
  it("knows JPEG, PNG, and WebP by their first bytes only", () => {
    expect(imageType(image.bytes)).toBe("image/jpeg");
    expect(imageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(imageType(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(imageType(new TextEncoder().encode("RIFF1234WAVE"))).toBeNull();
    expect(imageType(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
    expect(imageType(new Uint8Array())).toBeNull();
  });
});
