import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { ApiResult } from "@/lib/client-api";
import { fromB64u } from "@/lib/crypto/encoding";
import { nextSeq, queueAll, queueClear, queueDelete, queuePut } from "@/lib/data/queue";
import { flushQueue, type Transport } from "@/lib/data/sync";

const sealed = (n: number) => new Uint8Array(40).fill(n);
const put = (entryId: string, n = 1) => queuePut({ entryId, kind: "put", occurredOn: "2026-12-01", sealed: sealed(n), seq: nextSeq() });
const del = (entryId: string) => queuePut({ entryId, kind: "delete", seq: nextSeq() });

/** Server palsu: idempoten seperti server asli (id klien). */
function fakeServer() {
  const rows = new Map<string, Uint8Array>();
  const calls: string[] = [];
  let online = true;
  let override: ((method: string, url: string) => ApiResult<Record<string, unknown>> | null) | null = null;
  const transport: Transport = async (method, url, body) => {
    calls.push(`${method} ${url}`);
    if (!online) return { ok: false, status: 0, error: "offline" };
    const o = override?.(method, url);
    if (o) return o;
    const id = url.split("/").pop()!;
    if (method === "PUT") {
      const created = !rows.has(id);
      rows.set(id, fromB64u((body as { ciphertext: string }).ciphertext)!);
      return { ok: true, status: created ? 201 : 200, data: { id } };
    }
    return rows.delete(id) ? { ok: true, status: 200, data: {} } : { ok: false, status: 404, error: "Tidak ditemukan" };
  };
  return { rows, calls, transport, setOnline: (v: boolean) => (online = v), setOverride: (f: typeof override) => (override = f) };
}

beforeEach(async () => {
  await queueClear();
});

describe("antrean offline (PRD 8.8)", () => {
  it("offline: operasi tetap di antrean; daring: terkirim sekali dan antrean kosong", async () => {
    const s = fakeServer();
    s.setOnline(false);
    await put("a");
    await put("b");
    const r1 = await flushQueue(s.transport);
    expect(r1.blocked).toBe("network");
    expect((await queueAll()).map((o) => o.entryId)).toEqual(["a", "b"]);
    expect(s.rows.size).toBe(0);

    s.setOnline(true);
    const r2 = await flushQueue(s.transport);
    expect(r2.blocked).toBeNull();
    expect(r2.putOk.sort()).toEqual(["a", "b"]);
    expect(await queueAll()).toEqual([]);
    expect(s.rows.size).toBe(2);
  });

  it("offline lalu daring tidak menggandakan entri, walau dikirim ulang berkali-kali", async () => {
    const s = fakeServer();
    await put("x");
    await flushQueue(s.transport);
    // simulasi: respons hilang di jalan, klien mengira belum terkirim dan mengirim ulang op yang sama
    await put("x");
    await flushQueue(s.transport);
    await put("x");
    await flushQueue(s.transport);
    expect(s.rows.size).toBe(1);
    expect([...s.rows.keys()]).toEqual(["x"]);
  });

  it("dua pengiriman bersamaan digabung menjadi satu", async () => {
    const s = fakeServer();
    await put("a");
    const [r1, r2] = await Promise.all([flushQueue(s.transport), flushQueue(s.transport)]);
    expect(r1).toBe(r2);
    expect(s.calls.filter((c) => c.startsWith("PUT")).length).toBe(1);
  });

  it("operasi baru menggantikan yang lama untuk entri yang sama: ubah dua kali = satu PUT terakhir", async () => {
    const s = fakeServer();
    s.setOnline(false);
    await put("a", 1);
    await put("a", 2);
    await flushQueue(s.transport);
    expect(await queueAll()).toHaveLength(1);
    s.setOnline(true);
    await flushQueue(s.transport);
    expect([...s.rows.get("a")!]).toEqual([...sealed(2)]);
  });

  it("tulis lalu hapus sebelum terkirim berakhir menjadi satu DELETE yang tidak mengganggu (404 = berhasil)", async () => {
    const s = fakeServer();
    s.setOnline(false);
    await put("a");
    await del("a");
    s.setOnline(true);
    const r = await flushQueue(s.transport);
    expect(r.deleted).toEqual(["a"]);
    expect(s.rows.size).toBe(0);
    expect(await queueAll()).toEqual([]);
  });

  it("hapus pada entri yang sudah ada di server menghapusnya", async () => {
    const s = fakeServer();
    await put("a");
    await flushQueue(s.transport);
    expect(s.rows.size).toBe(1);
    await del("a");
    await flushQueue(s.transport);
    expect(s.rows.size).toBe(0);
  });

  it("urutan pengiriman mengikuti urutan dibuat", async () => {
    const s = fakeServer();
    for (const id of ["c", "a", "b"]) await put(id);
    await flushQueue(s.transport);
    expect(s.calls).toEqual(["PUT /api/entries/c", "PUT /api/entries/a", "PUT /api/entries/b"]);
  });

  it("operasi yang digantikan selagi permintaan berjalan tidak ikut terhapus dari antrean", async () => {
    const s = fakeServer();
    await put("a", 1);
    const slow: Transport = async (m, u, b) => {
      await put("a", 9); // pengguna mengubah entri yang sama saat permintaan pertama masih berjalan
      return s.transport(m, u, b);
    };
    await flushQueue(slow);
    const left = await queueAll();
    expect(left).toHaveLength(1);
    expect(left[0].kind === "put" && left[0].sealed[0]).toBe(9);
    await flushQueue(s.transport);
    expect(await queueAll()).toEqual([]);
    expect(s.rows.get("a")![0]).toBe(9);
  });

  it("401 menghentikan pengiriman dan menyimpan antrean (sesi habis, data aman)", async () => {
    const s = fakeServer();
    s.setOverride(() => ({ ok: false, status: 401, error: "Tidak diizinkan" }));
    await put("a");
    const r = await flushQueue(s.transport);
    expect(r.blocked).toBe("auth");
    expect(await queueAll()).toHaveLength(1);
  });

  it("5xx dan 429 diulang nanti; 4xx permanen dibuang agar antrean tidak macet", async () => {
    const s = fakeServer();
    await put("a");
    s.setOverride(() => ({ ok: false, status: 503, error: "x" }));
    expect((await flushQueue(s.transport)).blocked).toBe("network");
    s.setOverride(() => ({ ok: false, status: 429, error: "x" }));
    expect((await flushQueue(s.transport)).blocked).toBe("network");
    expect(await queueAll()).toHaveLength(1);

    s.setOverride((m, u) => (u.endsWith("/a") ? { ok: false, status: 422, error: "Batas jumlah catatan tercapai" } : null));
    await put("b");
    const r = await flushQueue(s.transport);
    expect(r.dropped).toEqual([{ entryId: "a", status: 422, error: "Batas jumlah catatan tercapai" }]);
    expect(r.putOk).toEqual(["b"]);
    expect(await queueAll()).toEqual([]);
  });

  it("antrean hanya berisi ciphertext (tidak ada teks polos)", async () => {
    await put("a");
    const all = await queueAll();
    expect(Object.keys(all[0]).sort()).toEqual(["entryId", "kind", "occurredOn", "sealed", "seq"]);
    await queueDelete("a");
    expect(await queueAll()).toEqual([]);
  });
});
