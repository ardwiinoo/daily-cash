import { vaultAad } from "@/lib/crypto/aad";
import { fromBase64, toBase64 } from "@/lib/crypto/encoding";
import { openJson, sealJson } from "@/lib/crypto/envelope";
import { defaultVault, parseVault, type VaultContent } from "@/lib/domain/vault-model";
import { KEY_VERSION, type Ctx } from "./ctx";

/** `blob` is the sealed vault (base64), kept on the device so categories are available offline. */
export type VaultState = { version: number; content: VaultContent; blob: string };
export type VaultLoad = { ok: true; state: VaultState } | { ok: false; reason: "missing" | "unreadable" | "network" | "failed" };

const MAX_TRIES = 3;

/** Reads and decrypts the vault. "missing" means this account never wrote one. */
export async function readVault(ctx: Ctx): Promise<VaultLoad> {
  const r = await ctx.http<{ version: number; blob: string }>("GET", "/api/vault");
  if (!r.ok) return { ok: false, reason: r.status === 404 ? "missing" : r.status === 0 ? "network" : "failed" };
  const content = await openVaultBlob(ctx, r.data.blob);
  return content ? { ok: true, state: { version: r.data.version, content, blob: r.data.blob } } : { ok: false, reason: "unreadable" };
}

/** Decrypts a sealed vault; null when it cannot be opened or has the wrong shape. */
export async function openVaultBlob(ctx: Ctx, blob: string): Promise<VaultContent | null> {
  const bytes = fromBase64(blob);
  if (!bytes) return null;
  return parseVault(await openJson(ctx.key, bytes, vaultAad(ctx.userId, KEY_VERSION, 1)));
}

async function write(ctx: Ctx, content: VaultContent, expected: number) {
  const sealed = await sealJson(ctx.key, content, vaultAad(ctx.userId, KEY_VERSION, 1));
  const blob = toBase64(sealed);
  const r = await ctx.http<{ version: number }>("PUT", "/api/vault", { expected_version: expected, blob });
  return { r, blob };
}

export type Mutation = { ok: true; state: VaultState } | { ok: false; reason: "unreadable" | "network" | "failed" | "conflict" | "refused"; detail?: string };

/**
 * Read, apply a pure function, write with the version we read. On a version conflict, read again and
 * re-apply, up to three times. First use creates the default vault (expected_version 0).
 * An unreadable vault is never overwritten.
 */
export async function mutateVault(
  ctx: Ctx,
  fn: (v: VaultContent) => { ok: true; value: VaultContent } | { ok: false; reason: string },
  makeId?: () => string,
): Promise<Mutation> {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const cur = await readVault(ctx);
    let base: VaultContent;
    let version = 0;
    if (cur.ok) {
      base = cur.state.content;
      version = cur.state.version;
    } else if (cur.reason === "missing") base = defaultVault(makeId);
    else return { ok: false, reason: cur.reason };

    const next = fn(base);
    if (!next.ok) return { ok: false, reason: "refused", detail: next.reason };
    const { r: w, blob } = await write(ctx, next.value, version);
    if (w.ok) return { ok: true, state: { version: w.data.version, content: next.value, blob } };
    if (w.status === 409) continue; // someone else wrote first: read again and re-apply
    return { ok: false, reason: w.status === 0 ? "network" : "failed" };
  }
  return { ok: false, reason: "conflict" };
}

/** Loads the vault, creating the default one on first use. */
export async function ensureVault(ctx: Ctx, makeId?: () => string): Promise<Mutation> {
  const cur = await readVault(ctx);
  if (cur.ok) return { ok: true, state: cur.state };
  if (cur.reason !== "missing") return { ok: false, reason: cur.reason };
  return mutateVault(ctx, (v) => ({ ok: true, value: v }), makeId);
}
