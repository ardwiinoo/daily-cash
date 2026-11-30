import { EventEmitter } from "node:events";
import https from "node:https";
import { createECDH, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSender } from "@/lib/push/sender";

// Kunci VAPID dan langganan dibuat saat tes (sintetis); penerima palsu menggantikan layanan push.
const b64u = (b: Buffer) => b.toString("base64url");
function vapidPair() {
  const e = createECDH("prime256v1");
  e.generateKeys();
  return { pub: b64u(e.getPublicKey()), priv: b64u(e.getPrivateKey()) };
}
function subscription() {
  const e = createECDH("prime256v1");
  e.generateKeys();
  return { endpoint: "https://fcm.googleapis.com/fcm/send/uji", p256dh: b64u(e.getPublicKey()), auth: b64u(randomBytes(16)) };
}

/** Penerima palsu: menggantikan https.request; membalas dengan status tertentu dan merekam permintaan. */
function fakeReceiver(status: number) {
  const seen: { headers: Record<string, string>; bytes: number }[] = [];
  const spy = vi.spyOn(https, "request").mockImplementation(((opts: { headers: Record<string, string> }, cb: (r: unknown) => void) => {
    const req = new EventEmitter() as EventEmitter & { write: (b: Buffer) => void; end: () => void; destroy: () => void };
    let bytes = 0;
    req.write = (b) => void (bytes += b.length);
    req.destroy = () => {};
    req.end = () => {
      seen.push({ headers: opts.headers, bytes });
      const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: object };
      res.statusCode = status;
      res.headers = {};
      cb(res);
      res.emit("data", Buffer.from(""));
      res.emit("end");
    };
    return req;
  }) as unknown as typeof https.request);
  return { spy, seen };
}

describe("pengirim push nyata (bukan PUSH_FAKE)", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    const k = vapidPair();
    delete process.env.PUSH_FAKE;
    process.env.VAPID_PUBLIC_KEY = k.pub;
    process.env.VAPID_PRIVATE_KEY = k.priv;
    process.env.VAPID_SUBJECT = "mailto:uji@example.test";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...saved };
  });

  it("getSender() nyata bisa dibuat (regresi: impor web-push undefined)", () => {
    expect(() => getSender()).not.toThrow();
    expect(typeof getSender()).toBe("function");
  });

  it("mengirim muatan terenkripsi dengan header VAPID ke penerima dan mengembalikan status", async () => {
    const { seen } = fakeReceiver(201);
    const r = await getSender()(subscription(), JSON.stringify({ t: "ingat" }));
    expect(r.status).toBe(201);
    expect(seen).toHaveLength(1);
    expect(seen[0].headers.Authorization).toMatch(/^vapid /);
    expect(seen[0].headers["Content-Encoding"]).toBeTruthy();
    expect(seen[0].bytes).toBeGreaterThan(0);
  });

  it("410 dari layanan push diteruskan (langganan mati)", async () => {
    fakeReceiver(410);
    expect((await getSender()(subscription(), "{}")).status).toBe(410);
  });

  it("galat jaringan menjadi status 0 tanpa melempar", async () => {
    vi.spyOn(https, "request").mockImplementation((() => {
      throw new Error("jaringan putus");
    }) as unknown as typeof https.request);
    expect((await getSender()(subscription(), "{}")).status).toBe(0);
  });
});
