import type { QueueOp } from "@/lib/domain/queue";

/** Where pending operations live. Ciphertext and ids only; never plaintext. */
export interface QueueStore {
  all(): Promise<QueueOp[]>;
  put(op: QueueOp): Promise<void>;
  remove(id: string): Promise<void>;
  /** The account this queue belongs to. */
  owner(): Promise<string | null>;
  setOwner(userId: string): Promise<void>;
  /** The last sealed vault (ciphertext), so categories exist offline. */
  vaultCopy(): Promise<string | null>;
  setVaultCopy(blob: string): Promise<void>;
  clear(): Promise<void>;
}

export function memoryQueueStore(): QueueStore {
  let ops = new Map<string, QueueOp>();
  let who: string | null = null;
  let copy: string | null = null;
  return {
    all: async () => [...ops.values()],
    put: async (op) => void ops.set(op.id, op),
    remove: async (id) => void ops.delete(id),
    owner: async () => who,
    setOwner: async (u) => void (who = u),
    vaultCopy: async () => copy,
    setVaultCopy: async (b) => void (copy = b),
    clear: async () => {
      ops = new Map();
      who = null;
      copy = null;
    },
  };
}

const DB = "kas-queue";
const OPS = "ops";
const META = "meta";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(OPS, { keyPath: "id" });
      req.result.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const req = fn(t);
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export function indexedDbQueueStore(): QueueStore {
  return {
    all: async () => ((await tx<QueueOp[]>([OPS], "readonly", (t) => t.objectStore(OPS).getAll())) ?? []) as QueueOp[],
    put: async (op) => void (await tx([OPS], "readwrite", (t) => t.objectStore(OPS).put(op))),
    remove: async (id) => void (await tx([OPS], "readwrite", (t) => t.objectStore(OPS).delete(id))),
    owner: async () => ((await tx<string | undefined>([META], "readonly", (t) => t.objectStore(META).get("owner"))) ?? null) as string | null,
    setOwner: async (u) => void (await tx([META], "readwrite", (t) => t.objectStore(META).put(u, "owner"))),
    vaultCopy: async () => ((await tx<string | undefined>([META], "readonly", (t) => t.objectStore(META).get("vault"))) ?? null) as string | null,
    setVaultCopy: async (b) => void (await tx([META], "readwrite", (t) => t.objectStore(META).put(b, "vault"))),
    clear: async () =>
      void (await tx([OPS, META], "readwrite", (t) => {
        t.objectStore(OPS).clear();
        t.objectStore(META).clear();
      })),
  };
}
