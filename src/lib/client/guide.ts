import { withGuideSeen } from "@/lib/domain/guide";
import type { VaultContent } from "@/lib/domain/vault-model";
import type { QueueStore } from "./queue-store";
import type { Mutation } from "./vault";

type Change = (fn: (v: VaultContent) => { ok: true; value: VaultContent }) => Promise<Mutation>;

/** Writes the seen state into the vault if this device still owes it. Safe to call often; does nothing without a marker. */
export async function sendGuideClosed(change: Change, store: QueueStore): Promise<void> {
  if (!(await store.guideClosed())) return;
  if ((await change((v) => ({ ok: true, value: withGuideSeen(v) }))).ok) await store.setGuideClosed(false);
}

/** The person closed the guide: remember it here first, so that being offline does not lose it. */
export async function closeGuide(change: Change, store: QueueStore): Promise<void> {
  await store.setGuideClosed(true);
  await sendGuideClosed(change, store);
}
