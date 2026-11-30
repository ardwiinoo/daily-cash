import type { ApiResult } from "@/lib/client-api";
import { toB64u } from "@/lib/crypto/encoding";
import { queueAll, queueDelete, queueGet, type QueueOp } from "./queue";

export type Transport = (method: string, url: string, body?: unknown) => Promise<ApiResult<Record<string, unknown>>>;

export type FlushResult = {
  /** id yang sudah diterima server (put) */
  putOk: string[];
  /** id yang sudah terhapus di server (atau memang tidak ada) */
  deleted: string[];
  /** operasi ditolak server secara permanen (4xx selain 401) dan dibuang dari antrean */
  dropped: Array<{ entryId: string; status: number; error: string }>;
  /** berhenti karena: jaringan/server tidak tersedia, atau sesi tidak sah */
  blocked: "network" | "auth" | null;
};

let inFlight: Promise<FlushResult> | null = null;

/**
 * Kirim antrean berurutan. Idempoten: id entri dibuat klien, PUT yang sama aman dikirim ulang, dan
 * DELETE pada entri yang sudah tidak ada dianggap berhasil. Jadi "offline lalu daring" atau kirim ganda
 * tidak pernah menggandakan entri. Hanya satu pengiriman berjalan sekaligus.
 */
export function flushQueue(transport: Transport): Promise<FlushResult> {
  if (inFlight) return inFlight;
  inFlight = doFlush(transport).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doFlush(transport: Transport): Promise<FlushResult> {
  const out: FlushResult = { putOk: [], deleted: [], dropped: [], blocked: null };
  for (const op of await queueAll()) {
    const res = await send(transport, op);
    if (res.ok || (op.kind === "delete" && res.status === 404)) {
      // hanya hapus dari antrean bila operasinya belum digantikan selagi permintaan berjalan
      const cur = await queueGet(op.entryId);
      if (cur && cur.seq === op.seq) await queueDelete(op.entryId);
      (op.kind === "put" ? out.putOk : out.deleted).push(op.entryId);
      continue;
    }
    if (res.status === 401) {
      out.blocked = "auth";
      return out;
    }
    if (res.status === 0 || res.status >= 500 || res.status === 429) {
      out.blocked = "network";
      return out;
    }
    // 4xx permanen (400/409/413/422): tidak akan pernah berhasil, jangan macet selamanya
    const cur = await queueGet(op.entryId);
    if (cur && cur.seq === op.seq) await queueDelete(op.entryId);
    out.dropped.push({ entryId: op.entryId, status: res.status, error: res.error });
  }
  return out;
}

function send(transport: Transport, op: QueueOp) {
  return op.kind === "put"
    ? transport("PUT", `/api/entries/${op.entryId}`, { occurredOn: op.occurredOn, ciphertext: toB64u(op.sealed), keyVersion: 1 })
    : transport("DELETE", `/api/entries/${op.entryId}`);
}
