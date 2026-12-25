/** Loaded on demand (one chunk) so the crypto and sync code stays out of every route's first load. */
export { loadKey } from "@/lib/crypto/key-store";
export { startApp } from "./bootstrap";
export { closeGuide, sendGuideClosed } from "./guide";
export { indexedDbQueueStore } from "./queue-store";
export { enqueueOp, replay } from "./sync";
export { mutateVault } from "./vault";
