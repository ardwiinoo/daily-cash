/**
 * Stores only the non-extractable CryptoKey in IndexedDB (one account per browser profile).
 * The raw key bytes are zeroed by the caller right after the import.
 */
const DB_NAME = "kas-keys";
const STORE = "keys";
const KEY_ID = "enc";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveKey(key: CryptoKey): Promise<void> {
  await run("readwrite", (s) => s.put(key, KEY_ID));
}

export async function loadKey(): Promise<CryptoKey | null> {
  const k = await run<CryptoKey | undefined>("readonly", (s) => s.get(KEY_ID));
  return k ?? null;
}

export async function deleteKey(): Promise<void> {
  await run("readwrite", (s) => s.delete(KEY_ID));
}
