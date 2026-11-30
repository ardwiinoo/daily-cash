// Penyimpanan kunci di perangkat (PRD 7.4): CryptoKey non-extractable di IndexedDB.
// JavaScript tidak bisa membaca byte kuncinya. Keluar dari perangkat menghapusnya.
// Hanya untuk peramban.

const DB_NAME = "kas-keystore";
const STORE = "keys";
const ID = "account";

/** authLookup (penanda publik akun, bukan rahasia) dipakai untuk memeriksa frasa tanpa menyimpan frasanya. */
export type StoredAccount = { userId: string; encKey: CryptoKey; authLookup?: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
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

export async function saveAccount(a: StoredAccount): Promise<void> {
  if (a.encKey.extractable) throw new Error("Kunci harus non-extractable");
  await tx("readwrite", (s) => s.put({ userId: a.userId, encKey: a.encKey, authLookup: a.authLookup }, ID));
}

export async function loadAccount(): Promise<StoredAccount | null> {
  const v = await tx<StoredAccount | undefined>("readonly", (s) => s.get(ID) as IDBRequest<StoredAccount | undefined>);
  return v ?? null;
}

export async function clearAccount(): Promise<void> {
  await tx("readwrite", (s) => s.delete(ID));
}
