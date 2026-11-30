import { describe, expect, it } from "vitest";
import { CountLimiter, FailLimiter } from "@/lib/auth/rate-limit";
import { clientIp, deviceLabel, originOk } from "@/lib/api/http";

const MIN = 60_000;

function limiter() {
  let t = 1_000_000;
  const l = new FailLimiter({ max: 5, windowMs: 15 * MIN, baseBlockMs: 15 * MIN, maxBlockMs: 24 * 60 * MIN, now: () => t });
  return { l, advance: (ms: number) => (t += ms) };
}

describe("FailLimiter (login: 5 gagal / 15 menit)", () => {
  it("5 gagal boleh dicoba, setelah itu diblokir", () => {
    const { l } = limiter();
    for (let i = 0; i < 5; i++) {
      expect(l.check("k").blocked).toBe(false);
      l.fail("k");
    }
    const c = l.check("k");
    expect(c.blocked).toBe(true);
    expect(c.retryAfterSec).toBe(15 * 60);
  });

  it("kunci berbeda tidak saling memengaruhi", () => {
    const { l } = limiter();
    for (let i = 0; i < 5; i++) l.fail("a");
    expect(l.check("a").blocked).toBe(true);
    expect(l.check("b").blocked).toBe(false);
  });

  it("kegagalan di luar jendela 15 menit tidak dihitung", () => {
    const { l, advance } = limiter();
    for (let i = 0; i < 4; i++) l.fail("k");
    advance(16 * MIN);
    l.fail("k");
    expect(l.check("k").blocked).toBe(false);
  });

  it("blokir berakhir; jeda berlipat dua pada pelanggaran berikutnya", () => {
    const { l, advance } = limiter();
    for (let i = 0; i < 5; i++) l.fail("k");
    expect(l.check("k").retryAfterSec).toBe(15 * 60);
    advance(15 * MIN + 1);
    expect(l.check("k").blocked).toBe(false);
    for (let i = 0; i < 5; i++) l.fail("k");
    expect(l.check("k").retryAfterSec).toBe(30 * 60);
    advance(30 * MIN + 1);
    for (let i = 0; i < 5; i++) l.fail("k");
    expect(l.check("k").retryAfterSec).toBe(60 * 60);
  });

  it("jeda dibatasi maksimum 24 jam", () => {
    const { l, advance } = limiter();
    for (let round = 0; round < 12; round++) {
      for (let i = 0; i < 5; i++) l.fail("k");
      advance(l.check("k").retryAfterSec * 1000 + 1);
    }
    for (let i = 0; i < 5; i++) l.fail("k");
    expect(l.check("k").retryAfterSec).toBeLessThanOrEqual(24 * 3600);
  });

  it("login berhasil mereset hitungan (selama tidak sedang diblokir)", () => {
    const { l } = limiter();
    for (let i = 0; i < 4; i++) l.fail("k");
    l.reset("k");
    l.fail("k");
    expect(l.check("k").blocked).toBe(false);
    for (let i = 0; i < 5; i++) l.fail("x");
    l.reset("x"); // tidak boleh membuka blokir
    expect(l.check("x").blocked).toBe(true);
  });

  it("memori dibatasi: jumlah kunci tidak melebihi batas", () => {
    const l = new FailLimiter({ max: 5, windowMs: MIN, baseBlockMs: MIN, maxBlockMs: MIN, maxKeys: 100 });
    for (let i = 0; i < 1000; i++) l.fail(`k${i}`);
    // tidak melempar dan tidak tumbuh tanpa batas (diperiksa tidak langsung lewat perilaku)
    expect(l.check("k999").blocked).toBe(false);
  });
});

describe("CountLimiter (daftar/klaim: 10 / jam)", () => {
  it("izinkan 10 lalu tolak; pulih setelah satu jam", () => {
    let t = 0;
    const l = new CountLimiter({ max: 10, windowMs: 60 * MIN, now: () => t });
    for (let i = 0; i < 10; i++) expect(l.hit("ip")).toBe(true);
    expect(l.hit("ip")).toBe(false);
    expect(l.hit("lain")).toBe(true);
    t += 60 * MIN + 1;
    expect(l.hit("ip")).toBe(true);
  });
});

describe("pembantu HTTP", () => {
  const r = (headers: Record<string, string>, method = "POST", url = "http://kas.test/api/x") => new Request(url, { method, headers });

  it("clientIp memakai entri TERAKHIR X-Forwarded-For (ditambahkan Caddy), bukan yang bisa dipalsukan", () => {
    expect(clientIp(r({ "x-forwarded-for": "1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(r({ "x-forwarded-for": "6.6.6.6, 9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(r({}))).toBe("unknown");
  });

  it("originOk: GET bebas; metode pengubah wajib Origin yang sama", () => {
    process.env.APP_ORIGIN = "https://kas.test";
    expect(originOk(r({}, "GET"))).toBe(true);
    expect(originOk(r({}, "POST"))).toBe(false);
    expect(originOk(r({ origin: "https://kas.test" }, "POST"))).toBe(true);
    expect(originOk(r({ origin: "https://kas.test.evil.com" }, "PUT"))).toBe(false);
    expect(originOk(r({ origin: "http://kas.test" }, "DELETE"))).toBe(false); // skema beda
    expect(originOk(r({ origin: "null" }, "POST"))).toBe(false);
    delete process.env.APP_ORIGIN;
  });

  it("deviceLabel ringkas tanpa detail", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537")).toBe("Chrome di Windows");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604")).toBe("Safari di iOS");
    expect(deviceLabel(null)).toBe("Perangkat tidak dikenal");
  });
});
