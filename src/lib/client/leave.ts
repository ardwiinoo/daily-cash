import { deleteKey } from "@/lib/crypto/key-store";
import { api } from "./api";
import { indexedDbQueueStore } from "./queue-store";

/** Ends this session on the server, then removes the key and the queue from this device. */
export async function signOut(everywhere = false): Promise<void> {
  await api("POST", everywhere ? "/api/auth/logout-all" : "/api/auth/logout");
  await forgetKey();
}

/** After deleting the account, or on sign-out: the key and queued work go too. */
export async function forgetKey(): Promise<void> {
  await deleteKey();
  await indexedDbQueueStore().clear().catch(() => {});
}
