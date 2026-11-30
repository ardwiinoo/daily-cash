import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { REMINDER_PAYLOAD } from "@/lib/push/payload";
import { prismaDeps, runTick } from "@/lib/push/scheduler";
import type { Sender } from "@/lib/push/sender";
import { ownerPool, seedEntry, seedUser } from "./helpers";

// Penjadwal dengan JAM PALSU terhadap Postgres sungguhan (PRD 10, gerbang Fase 5).
// "Hari ini" = tanggal UTC asli (klaim harian dibatasi DB pada +-1 hari dari sekarang), jam dipalsukan.

let owner: pg.Pool;
const D = new Date().toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const D1 = addDays(D, 1);
const pad = (n: number) => String(n).padStart(2, "0");
/** Waktu dinding Asia/Jakarta (UTC+7) pada tanggal `date` -> instan UTC. */
const jkt = (h: number, m: number, date = D) => new Date(`${date}T${pad(h - 7)}:${pad(m)}:00Z`);
const isoDow = (date: string) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

beforeAll(() => {
  process.env.DATABASE_URL = process.env.TEST_APP_URL;
  owner = ownerPool();
});
afterAll(async () => {
  await owner.end();
  const { getPrisma } = await import("@/lib/db");
  await getPrisma().$disconnect();
});

function fake() {
  const calls: Array<{ endpoint: string; payload: string }> = [];
  const statusFor: Record<string, number> = {};
  const sender: Sender = async (s, payload) => {
    calls.push({ endpoint: s.endpoint, payload });
    return { status: statusFor[s.endpoint] ?? 201 };
  };
  const to = (endpoint: string) => calls.filter((c) => c.endpoint === endpoint).length;
  return { calls, sender, statusFor, to };
}

async function mk(opts: { time?: string; days?: number; enabled?: boolean; tz?: string; subs?: number } = {}) {
  const u = await seedUser(owner, { tz: opts.tz });
  await owner.query("INSERT INTO reminders (user_id, enabled, time_local, days) VALUES ($1,$2,$3,$4)", [u, opts.enabled ?? true, opts.time ?? "20:00", opts.days ?? 127]);
  const eps: string[] = [];
  for (let i = 0; i < (opts.subs ?? 1); i++) {
    const e = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    await owner.query("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,'P','A')", [u, e]);
    eps.push(e);
  }
  return { u, eps, e: eps[0] };
}

describe("penjadwal pengingat (PRD 10)", () => {
  it("mengirim sekali pada jamnya; tidak lagi di tick berikutnya; restart tidak mengirim ganda", async () => {
    const f = fake();
    const x = await mk();
    const r1 = await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(x.e)).toBe(1);
    expect(r1.claimed).toBeGreaterThanOrEqual(1);

    await runTick(jkt(20, 6), prismaDeps(f.sender)); // menit berikutnya
    await runTick(jkt(20, 29), prismaDeps(f.sender)); // masih dalam jendela
    expect(f.to(x.e)).toBe(1);

    // "restart": instans penjadwal baru (dependensi baru), tick dalam jendela yang sama
    const restarted = fake();
    await runTick(jkt(20, 10), prismaDeps(restarted.sender));
    expect(restarted.to(x.e)).toBe(0);
    expect((await owner.query("SELECT last_sent_on::text d FROM reminders WHERE user_id=$1", [x.u])).rows[0].d).toBe(D);
  });

  it("dua penjadwal berjalan bersamaan (dua instance): hanya satu yang mengirim", async () => {
    const a = fake();
    const b = fake();
    const x = await mk();
    await Promise.all([runTick(jkt(20, 1), prismaDeps(a.sender)), runTick(jkt(20, 1), prismaDeps(b.sender))]);
    expect(a.to(x.e) + b.to(x.e)).toBe(1);
  });

  it("besok mengirim lagi (sekali per hari per pengguna)", async () => {
    const f = fake();
    const x = await mk();
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    await runTick(jkt(20, 5, D1), prismaDeps(f.sender));
    expect(f.to(x.e)).toBe(2);
    await runTick(jkt(20, 20, D1), prismaDeps(f.sender));
    expect(f.to(x.e)).toBe(2);
  });

  it("dilewati bila sudah ada entri hari itu; entri hari lain tidak menghalangi", async () => {
    const f = fake();
    const has = await mk();
    const other = await mk();
    await seedEntry(owner, has.u, D, "RAHASIA-NOMINAL-99999");
    await seedEntry(owner, other.u, addDays(D, -1));
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(has.e)).toBe(0);
    expect(f.to(other.e)).toBe(1);
  });

  it("terlambat lebih dari 30 menit dilewati; sebelum jam tidak dikirim; batas jendela tepat 30 menit", async () => {
    const f = fake();
    const early = await mk({ time: "20:00" });
    await runTick(jkt(19, 59), prismaDeps(f.sender)); // sebelum jam
    expect(f.to(early.e)).toBe(0);

    // jam pengingat 19:00 tetapi baru dicek 20:05 (65 menit terlambat, mis. server mati): dilewati hari itu
    const late = await mk({ time: "19:00" });
    // jam pengingat 20:00 dicek 20:29: masih dalam jendela
    const inside = await mk({ time: "20:00" });
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(late.e)).toBe(0);
    expect(f.to(early.e)).toBe(1); // 20:00 dan sekarang 20:05: tepat waktu
    expect(f.to(inside.e)).toBe(1);
    await runTick(jkt(23, 0), prismaDeps(f.sender));
    expect(f.to(late.e)).toBe(0); // tidak pernah dikirim hari itu

    // tepat 30 menit sesudah jam: jendela sudah tertutup; 29 menit masih terbuka
    const edge30 = await mk({ time: "21:00" });
    const edge29 = await mk({ time: "21:01" });
    await runTick(jkt(21, 30), prismaDeps(f.sender));
    expect(f.to(edge30.e)).toBe(0);
    expect(f.to(edge29.e)).toBe(1); // 21:30 - 21:01 = 29 menit
  });

  it("hanya pada hari yang dipilih (bitmask Sen..Min)", async () => {
    const f = fake();
    const bit = 1 << (isoDow(D) - 1);
    const on = await mk({ days: bit });
    const off = await mk({ days: 127 & ~bit });
    const none = await mk({ days: 0 });
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(on.e)).toBe(1);
    expect(f.to(off.e)).toBe(0);
    expect(f.to(none.e)).toBe(0);
  });

  it("nonaktif atau tanpa langganan: tidak ada pengiriman dan tidak ada klaim", async () => {
    const f = fake();
    const off = await mk({ enabled: false });
    const nosub = await mk({ subs: 0 });
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(off.e)).toBe(0);
    expect((await owner.query("SELECT last_sent_on FROM reminders WHERE user_id=$1", [off.u])).rows[0].last_sent_on).toBeNull();
    expect((await owner.query("SELECT last_sent_on FROM reminders WHERE user_id=$1", [nosub.u])).rows[0].last_sent_on).toBeNull();
  });

  it("zona waktu pengguna: 20:00 di Jakarta bukan 20:00 di London", async () => {
    const f = fake();
    const jk = await mk({ tz: "Asia/Jakarta" });
    const ldn = await mk({ tz: "Europe/London" });
    await runTick(jkt(20, 5), prismaDeps(f.sender)); // 13:05 UTC
    expect(f.to(jk.e)).toBe(1);
    expect(f.to(ldn.e)).toBe(0);
    await runTick(new Date(`${D}T20:05:00Z`), prismaDeps(f.sender)); // 20:05 di London (musim dingin)
    const month = Number(D.slice(5, 7));
    if (month >= 11 || month <= 2) expect(f.to(ldn.e)).toBe(1); // UTC+0; di musim panas London UTC+1 jadi 21:05 (di luar jendela)
  });

  it("beberapa perangkat satu pengguna: semua dikirimi, klaim hanya sekali", async () => {
    const f = fake();
    const x = await mk({ subs: 3 });
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    for (const e of x.eps) expect(f.to(e)).toBe(1);
    await runTick(jkt(20, 6), prismaDeps(f.sender));
    for (const e of x.eps) expect(f.to(e)).toBe(1);
  });

  it("respons 404/410 menghapus langganan; 5xx dan galat jaringan tidak; 2xx mencatat last_ok_at", async () => {
    const f = fake();
    const x = await mk({ subs: 5 });
    const [gone, missing, flaky, down, ok] = x.eps;
    f.statusFor[gone] = 410;
    f.statusFor[missing] = 404;
    f.statusFor[flaky] = 503;
    f.statusFor[down] = 0;
    const r = await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(r).toMatchObject({ sent: 1, removed: 2, failed: 2 });
    const left = (await owner.query("SELECT endpoint, last_ok_at FROM push_subscriptions WHERE user_id=$1 ORDER BY endpoint", [x.u])).rows;
    expect(left.map((l) => l.endpoint).sort()).toEqual([flaky, down, ok].sort());
    expect(left.find((l) => l.endpoint === ok)!.last_ok_at).not.toBeNull();
    expect(left.find((l) => l.endpoint === flaky)!.last_ok_at).toBeNull();
  });

  it("pengirim yang melempar galat tidak menghentikan penjadwal", async () => {
    const calls: string[] = [];
    const sender: Sender = async (s) => {
      calls.push(s.endpoint);
      if (calls.length === 1) throw new Error("jaringan putus");
      return { status: 201 };
    };
    const x = await mk({ subs: 2 });
    const r = await runTick(jkt(20, 5), prismaDeps(sender));
    expect(r.failed).toBeGreaterThanOrEqual(1);
    expect(calls).toEqual(expect.arrayContaining(x.eps));
  });

  it("isi notifikasi umum dan tanpa data pengguna", async () => {
    const f = fake();
    const x = await mk();
    await seedEntry(owner, x.u, addDays(D, -1), "NOMINAL-12345-RAHASIA");
    await owner.query("INSERT INTO vault (user_id, blob, version) VALUES ($1, $2, 1)", [x.u, Buffer.from("NAMA-PENGGUNA-VIONA")]);
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    const mine = f.calls.filter((c) => c.endpoint === x.e);
    expect(mine).toHaveLength(1);
    expect(mine[0].payload).toBe(REMINDER_PAYLOAD);
    const p = JSON.parse(mine[0].payload) as Record<string, string>;
    expect(Object.keys(p).sort()).toEqual(["body", "title", "url"]);
    expect(p.body).toBe("Kas Harian: sudah catat pengeluaran hari ini?");
    expect(p.url).toBe("/");
    for (const c of f.calls) {
      expect(c.payload).not.toMatch(/\d/); // tanpa angka (nominal/tanggal)
      expect(c.payload).not.toMatch(/NOMINAL|VIONA|RAHASIA/);
    }
  });

  it("zona waktu tidak valid di satu pengguna tidak merusak yang lain", async () => {
    const f = fake();
    await mk({ tz: "Bukan/Zona" });
    const good = await mk();
    await runTick(jkt(20, 5), prismaDeps(f.sender));
    expect(f.to(good.e)).toBe(1);
  });
});
