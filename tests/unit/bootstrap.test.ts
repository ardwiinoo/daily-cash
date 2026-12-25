// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startApp, type Start, type StartDeps } from "@/lib/client/bootstrap";
import type { Http } from "@/lib/client/ctx";
import { memoryQueueStore, type QueueStore } from "@/lib/client/queue-store";
import { mutateVault } from "@/lib/client/vault";
import { importEncKey } from "@/lib/crypto/envelope";

const USER = "00000000-0000-4000-8000-000000000001";
const never = () => new Promise<never>(() => undefined);
const boom = async () => {
  throw new Error("RAHASIA-uji");
};

let key: CryptoKey;
let other: CryptoKey;
let vault: { version: number; blob: string } | null;
let calls: string[];
let store: QueueStore;

const server: Http = (async (method: string, path: string, body?: unknown) => {
  calls.push(`${method} ${path}`);
  if (path === "/api/auth/session") return { ok: true, status: 200, data: { user_id: USER } };
  if (path === "/api/auth/logout") return { ok: true, status: 204, data: undefined };
  if (method === "GET") return vault ? { ok: true, status: 200, data: vault } : { ok: false, status: 404, error: "not_found" };
  const b = body as { expected_version: number; blob: string };
  if (b.expected_version !== (vault?.version ?? 0)) return { ok: false, status: 409, error: "version_conflict" };
  vault = { version: b.expected_version + 1, blob: b.blob };
  return { ok: true, status: 200, data: { version: vault.version } };
}) as Http;

/** The normal server, except for one path. */
const except = (path: string, answer: () => Promise<unknown>): Http => ((m: string, p: string, b?: unknown) => (p === path ? answer() : server(m, p, b))) as Http;
const status = (n: number) => async () => ({ ok: false, status: n, error: "x" });

/** Runs a start to its end, moving the fake clock; reports how long it took. */
async function run(over: Partial<StartDeps> = {}): Promise<{ r: Start; ms: number }> {
  const t0 = Date.now();
  let r: Start | undefined;
  let at = 0;
  void startApp({ http: server, loadKey: async () => key, store, ...over }).then((x) => {
    r = x;
    at = Date.now();
  });
  // WebCrypto runs in real time. The fake clock moves only while a time limit is pending, so a slow machine
  // cannot make crypto look like waiting. `performance` is not faked.
  const giveUp = performance.now() + 10_000;
  while (!r && performance.now() < giveUp) {
    await new Promise((f) => setImmediate(f));
    if (!r && vi.getTimerCount() > 0) await vi.advanceTimersByTimeAsync(100);
  }
  if (!r) throw new Error("startApp never settled");
  return { r, ms: at - t0 };
}

beforeAll(async () => {
  key = await importEncKey(new Uint8Array(32).fill(1));
  other = await importEncKey(new Uint8Array(32).fill(2));
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vault = null;
  calls = [];
  store = memoryQueueStore();
});
afterEach(() => vi.useRealTimers());

const makeVault = () => mutateVault({ http: server, key, userId: USER }, (v) => ({ ok: true, value: v }));

describe("New account opens to a working form", () => {
  it("An account without a vault gets the default vault and a copy on the device", async () => {
    const { r } = await run();
    expect(r.kind).toBe("ready");
    expect(vault?.version).toBe(1);
    expect(r.kind === "ready" && r.vault.categories.length).toBeGreaterThan(0);
    expect(await store.vaultCopy()).toBe(vault?.blob);
    expect(await store.owner()).toBe(USER);
  });

  it("A copy that cannot be written does not stop the app", async () => {
    expect((await run({ store: { ...store, setVaultCopy: boom } })).r.kind).toBe("ready");
  });
});

describe("Loading never hangs", () => {
  const cases: [string, () => Partial<StartDeps>, string][] = [
    ["reading the key", () => ({ loadKey: "X" as never }), "kunci"],
    ["the session, with nothing saved on the device", () => ({ http: "/api/auth/session" as never }), "sesi"],
    ["the queue owner", () => ({ store: "owner" as never }), "antrean"],
    ["reading the vault copy", () => ({ store: "vaultCopy" as never }), "antrean"],
    ["reading the queue", () => ({ store: "all" as never }), "antrean"],
    ["the vault, without a copy", () => ({ http: "/api/vault" as never }), "pengaturan"],
  ];
  const build = (over: Partial<StartDeps>, how: () => Promise<never>): Partial<StartDeps> => ({
    ...(over.loadKey ? { loadKey: how } : {}),
    ...(over.http ? { http: except(over.http as unknown as string, how) } : {}),
    ...(over.store ? { store: { ...store, [over.store as unknown as string]: how } } : {}),
  });
  for (const [name, over, code] of cases) {
    it(`Any start step throws: ${name}`, async () => {
      const { r } = await run(build(over(), boom));
      expect(r).toMatchObject({ kind: "stuck", code });
      expect(JSON.stringify(r)).not.toContain("RAHASIA");
    });
    it(`Any start step never finishes: ${name}`, async () => {
      const { r, ms } = await run(build(over(), never));
      expect(r).toMatchObject({ kind: "stuck", code });
      expect(ms).toBeLessThanOrEqual(10_500);
    });
  }

  it("Server errors and malformed answers end on the error screen", async () => {
    expect((await run({ http: except("/api/vault", status(500)) })).r).toMatchObject({ kind: "stuck", code: "pengaturan" });
    expect((await run({ http: except("/api/auth/session", async () => ({ ok: true, status: 200, data: undefined })) })).r).toMatchObject({ kind: "stuck" });
    expect((await run({ http: except("/api/vault", async () => ({ ok: true, status: 200, data: undefined })) })).r).toMatchObject({ kind: "stuck", code: "pengaturan" });
  });

  it("A vault that another key sealed is reported and not overwritten", async () => {
    await makeVault();
    const before = vault;
    const { r } = await run({ loadKey: async () => other });
    expect(r).toMatchObject({ kind: "stuck", code: "pengaturan" });
    expect(vault).toEqual(before);
  });

  it("Slow server with a device copy: opens from the copy after the request limit", async () => {
    await run();
    const { r, ms } = await run({ http: except("/api/vault", never) });
    expect(r.kind).toBe("ready");
    expect(ms).toBeGreaterThanOrEqual(10_000);
    expect(ms).toBeLessThanOrEqual(10_500);
  });

  it("Nothing answers but a copy exists: opens from the copy within one request limit", async () => {
    await run();
    const { r, ms } = await run({ http: never as unknown as Http });
    expect(r.kind).toBe("ready");
    expect(ms).toBeLessThanOrEqual(10_500);
  });
});

describe("Session without a key returns to sign-in", () => {
  it("Key was removed: ends the session, then asks to sign in", async () => {
    const { r } = await run({ loadKey: async () => null });
    expect(r).toEqual({ kind: "sign-in", noKey: true });
    expect(calls).toEqual(["POST /api/auth/logout"]);
  });

  it("The session was already gone", async () => {
    expect((await run({ loadKey: async () => null, http: except("/api/auth/logout", status(401)) })).r).toEqual({ kind: "sign-in", noKey: true });
    expect((await run({ http: except("/api/auth/session", status(401)) })).r).toEqual({ kind: "sign-in", noKey: false });
  });

  it("The session cannot be ended: error screen instead of a redirect", async () => {
    expect((await run({ loadKey: async () => null, http: except("/api/auth/logout", status(0)) })).r).toMatchObject({ kind: "stuck", code: "sesi" });
  });

  it("Key storage cannot be read: error screen, and the session is not ended", async () => {
    expect((await run({ loadKey: boom })).r).toMatchObject({ kind: "stuck", code: "kunci" });
    expect(calls).toEqual([]);
  });
});
