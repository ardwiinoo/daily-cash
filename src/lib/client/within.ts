/** Rejects when `work` does not finish in time. The work itself goes on; its late result is ignored. */
export function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** One access to storage on the device. */
export const STORAGE_MS = 5_000;
/** One request to the server. */
export const NETWORK_MS = 10_000;
