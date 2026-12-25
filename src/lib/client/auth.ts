import { deriveKeys } from "@/lib/crypto/keys";
import { importEncKey } from "@/lib/crypto/envelope";
import { saveKey } from "@/lib/crypto/key-store";
import { isValidPhrase, loadWordlist, phraseToEntropy } from "@/lib/crypto/phrase";
import { api, deviceLabel } from "./api";
import { NETWORK_MS, STORAGE_MS, within } from "./within";

export type AuthOutcome = { ok: true; userId: string; isOwner: boolean } | { ok: false; reason: "invalid_phrase" | "failed" | "limited" | "network" | "key_not_saved"; retryAfter?: number };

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

/** The server said yes. Without the key on this device the session is useless, so it is ended again. */
async function keepOnDevice(out: AuthOutcome, key: CryptoKey): Promise<AuthOutcome> {
  if (!out.ok) return out;
  try {
    await within(saveKey(key), STORAGE_MS);
    return out;
  } catch {
    await within(api("POST", "/api/auth/logout"), NETWORK_MS).catch(() => undefined);
    return { ok: false, reason: "key_not_saved" };
  }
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
  return keepOnDevice(outcome(r), cryptoKey);
}

export type InviteCheck = "ok" | "invalid" | "limited" | "network";

/** Asks the server whether the invite could be used, before any phrase exists. */
export async function checkInvite(invite: string): Promise<InviteCheck> {
  const r = await api<{ ok: true }>("POST", "/api/auth/invite-check", { invite: invite.trim() });
  if (r.ok) return "ok";
  if (r.status === 429) return "limited";
  if (r.status === 0) return "network";
  return "invalid";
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
  return keepOnDevice(outcome(r), cryptoKey);
}

export { forgetKey, signOut } from "./leave";
