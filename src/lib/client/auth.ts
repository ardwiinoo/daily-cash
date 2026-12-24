import { deriveKeys } from "@/lib/crypto/keys";
import { importEncKey } from "@/lib/crypto/envelope";
import { deleteKey, saveKey } from "@/lib/crypto/key-store";
import { isValidPhrase, loadWordlist, phraseToEntropy } from "@/lib/crypto/phrase";
import { api, deviceLabel } from "./api";
import { indexedDbQueueStore } from "./queue-store";

export type AuthOutcome = { ok: true; userId: string; isOwner: boolean } | { ok: false; reason: "invalid_phrase" | "failed" | "limited" | "network"; retryAfter?: number };

/** Derives the keys, keeps only a non-extractable CryptoKey, and wipes the raw bytes. */
async function keepKey(entropy: Uint8Array<ArrayBuffer>) {
  const keys = deriveKeys(entropy);
  const cryptoKey = await importEncKey(keys.encKey);
  keys.encKey.fill(0);
  entropy.fill(0);
  return { keys, cryptoKey };
}

type Reply = { user_id: string; is_owner: boolean };

function outcome(r: Awaited<ReturnType<typeof api<Reply>>>): AuthOutcome {
  if (r.ok) return { ok: true, userId: r.data.user_id, isOwner: r.data.is_owner };
  if (r.status === 429) return { ok: false, reason: "limited", retryAfter: r.retryAfter };
  if (r.status === 0) return { ok: false, reason: "network" };
  return { ok: false, reason: "failed" };
}

export async function signUp(invite: string, phrase: string): Promise<AuthOutcome> {
  const list = await loadWordlist();
  if (!isValidPhrase(phrase, list)) return { ok: false, reason: "invalid_phrase" };
  const { keys, cryptoKey } = await keepKey(phraseToEntropy(phrase, list));
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const r = await api<Reply>("POST", "/api/auth/register", {
    invite: invite.trim(),
    auth_lookup: keys.authLookup,
    auth_secret: keys.authSecret,
    tz,
    device_label: deviceLabel(),
  });
  const out = outcome(r);
  if (out.ok) await saveKey(cryptoKey);
  return out;
}

export async function signIn(phrase: string): Promise<AuthOutcome> {
  const list = await loadWordlist();
  if (!isValidPhrase(phrase, list)) return { ok: false, reason: "invalid_phrase" };
  const { keys, cryptoKey } = await keepKey(phraseToEntropy(phrase, list));
  const r = await api<Reply>("POST", "/api/auth/login", {
    auth_lookup: keys.authLookup,
    auth_secret: keys.authSecret,
    device_label: deviceLabel(),
  });
  const out = outcome(r);
  if (out.ok) await saveKey(cryptoKey);
  return out;
}

/** Ends this session on the server and always removes the key from this device. */
export async function signOut(everywhere = false): Promise<void> {
  await api("POST", everywhere ? "/api/auth/logout-all" : "/api/auth/logout");
  await deleteKey();
  await indexedDbQueueStore().clear().catch(() => {});
}

/** After deleting the account or all data, the key goes too. */
export async function forgetKey(): Promise<void> {
  await deleteKey();
  await indexedDbQueueStore().clear().catch(() => {});
}
