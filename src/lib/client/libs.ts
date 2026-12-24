/** Loaded on demand (one chunk) so the crypto and sync code stays out of every route's first load. */
export { loadKey } from "@/lib/crypto/key-store";
export { bindQueue, enqueueOp, replay } from "./sync";
export { ensureVault, mutateVault, openVaultBlob } from "./vault";
