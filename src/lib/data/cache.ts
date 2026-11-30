// Salinan vault TERENKRIPSI (ciphertext) untuk membuka aplikasi saat offline. Tidak ada teks polos di disk.

const DB_NAME = "kas-cache";
const STORE = "kv";

export type CachedVault = { blob: Uint8Array; version: number };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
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

export const cacheVault = (v: CachedVault) => run("readwrite", (s) => s.put(v, "vault"));
export const readCachedVault = async (): Promise<CachedVault | null> =>
  ((await run("readonly", (s) => s.get("vault") as IDBRequest<CachedVault | undefined>)) as CachedVault | undefined) ?? null;
export const clearCache = () => run("readwrite", (s) => s.clear());
