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
  /** The guide was closed on this device and the vault does not know it yet. */
  guideClosed(): Promise<boolean>;
  setGuideClosed(on: boolean): Promise<void>;
  clear(): Promise<void>;
}

export function memoryQueueStore(): QueueStore {
  let ops = new Map<string, QueueOp>();
  let who: string | null = null;
  let copy: string | null = null;
  let closed = false;
  return {
    all: async () => [...ops.values()],
    put: async (op) => void ops.set(op.id, op),
    remove: async (id) => void ops.delete(id),
    owner: async () => who,
    setOwner: async (u) => void (who = u),
    vaultCopy: async () => copy,
    setVaultCopy: async (b) => void (copy = b),
    guideClosed: async () => closed,
    setGuideClosed: async (on) => void (closed = on),
    clear: async () => {
      ops = new Map();
      who = null;
      copy = null;
      closed = false;
    },
  };
}

const DB = "kas-outbox";
const OPS = "ops";
const META = "meta";
/**
 * The name used before. App v2 used it too, at the same version but with another shape (only `ops`, keyed by
 * `entryId`), so opening it as ours fails on a device that once ran v2.
 */
const OLD_DB = "kas-queue";

const done = (t: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });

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

/** The old database if an earlier v3 release wrote it; null when there is none or when it belongs to v2. */
function openOld(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const req = indexedDB.open(OLD_DB);
    // Only fires when the database does not exist. Aborting leaves none behind.
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = (e) => {
      e.preventDefault();
      resolve(null);
    };
    req.onsuccess = () => {
      const db = req.result;
      if (db.objectStoreNames.contains(OPS) && db.objectStoreNames.contains(META)) return resolve(db);
      db.close();
      resolve(null);
    };
  });
}

/**
 * Moves what an earlier v3 release left behind. The new copy is written before the old one is removed, and
 * operations are keyed by entry id, so an interrupted move can simply run again. A v2 database is never touched.
 */
async function moveOld(): Promise<void> {
  const old = await openOld();
  if (!old) return;
  try {
    const read = old.transaction([OPS, META], "readonly");
    const ops = read.objectStore(OPS).getAll() as IDBRequest<QueueOp[]>;
    const owner = read.objectStore(META).get("owner") as IDBRequest<string | undefined>;
    const copy = read.objectStore(META).get("vault") as IDBRequest<string | undefined>;
    await done(read);
    if (!owner.result) return;

    const db = await openDb();
    try {
      const write = db.transaction([OPS, META], "readwrite");
      const meta = write.objectStore(META);
      let foreign = false;
      const current = meta.get("owner") as IDBRequest<string | undefined>;
      current.onsuccess = () => {
        // Another account already uses this device: its queue must not receive someone else's work.
        if (current.result && current.result !== owner.result) return void (foreign = true);
        if (!current.result) {
          meta.put(owner.result, "owner");
          if (copy.result) meta.put(copy.result, "vault");
        }
        const target = write.objectStore(OPS);
        for (const op of ops.result) {
          const mine = target.get(op.id) as IDBRequest<QueueOp | undefined>;
          mine.onsuccess = () => {
            if (!mine.result || mine.result.ts < op.ts) target.put(op);
          };
        }
      };
      await done(write);
      if (foreign) return;
    } finally {
      db.close();
    }

    const wipe = old.transaction([OPS, META], "readwrite");
    for (const op of ops.result) wipe.objectStore(OPS).delete(op.id);
    wipe.objectStore(META).clear();
    await done(wipe);
  } finally {
    old.close();
  }
}

export function indexedDbQueueStore(): QueueStore {
  let moved: Promise<void> | null = null;

  async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
    // Once per store. After a failure the next access tries again.
    moved ??= moveOld().catch((e) => {
      moved = null;
      throw e;
    });
    await moved;
    const db = await openDb();
    try {
      const t = db.transaction(stores, mode);
      const req = fn(t);
      await done(t);
      return req ? req.result : undefined;
    } finally {
      db.close();
    }
  }

  return {
    all: async () => ((await tx<QueueOp[]>([OPS], "readonly", (t) => t.objectStore(OPS).getAll())) ?? []) as QueueOp[],
    put: async (op) => void (await tx([OPS], "readwrite", (t) => t.objectStore(OPS).put(op))),
    remove: async (id) => void (await tx([OPS], "readwrite", (t) => t.objectStore(OPS).delete(id))),
    owner: async () => ((await tx<string | undefined>([META], "readonly", (t) => t.objectStore(META).get("owner"))) ?? null) as string | null,
    setOwner: async (u) => void (await tx([META], "readwrite", (t) => t.objectStore(META).put(u, "owner"))),
    vaultCopy: async () => ((await tx<string | undefined>([META], "readonly", (t) => t.objectStore(META).get("vault"))) ?? null) as string | null,
    setVaultCopy: async (b) => void (await tx([META], "readwrite", (t) => t.objectStore(META).put(b, "vault"))),
    guideClosed: async () => (await tx<boolean | undefined>([META], "readonly", (t) => t.objectStore(META).get("guideClosed"))) === true,
    setGuideClosed: async (on) => void (await tx([META], "readwrite", (t) => (on ? t.objectStore(META).put(true, "guideClosed") : t.objectStore(META).delete("guideClosed")) as IDBRequest)),
    clear: async () =>
      void (await tx([OPS, META], "readwrite", (t) => {
        t.objectStore(OPS).clear();
        t.objectStore(META).clear();
      })),
  };
}
