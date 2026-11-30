// Antrean offline (PRD 8.8, D6). Disimpan di IndexedDB: hanya ciphertext (tidak ada teks polos
// di disk). Satu operasi per entri (kunci = entryId); operasi yang lebih baru menggantikan yang lama,
// jadi tulis lalu hapus sebelum terkirim berakhir menjadi satu DELETE yang idempoten.

const DB_NAME = "kas-queue";
const STORE = "ops";

export type QueueOp =
  | { entryId: string; kind: "put"; occurredOn: string; sealed: Uint8Array; seq: number }
  | { entryId: string; kind: "delete"; seq: number };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "entryId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const queueAll = async (): Promise<QueueOp[]> =>
  ((await run("readonly", (s) => s.getAll() as IDBRequest<QueueOp[]>)) ?? []).sort((a, b) => a.seq - b.seq);

export const queuePut = (op: QueueOp) => run("readwrite", (s) => s.put(op));
export const queueDelete = (entryId: string) => run("readwrite", (s) => s.delete(entryId));
export const queueClear = () => run("readwrite", (s) => s.clear());

let seqCounter = 0;
/** Urutan naik walau dua operasi dibuat di milidetik yang sama. */
export function nextSeq(): number {
  seqCounter = Math.max(seqCounter + 1, Date.now() * 1000);
  return seqCounter;
}

export const queueGet = async (entryId: string): Promise<QueueOp | undefined> =>
  run("readonly", (s) => s.get(entryId) as IDBRequest<QueueOp | undefined>);
