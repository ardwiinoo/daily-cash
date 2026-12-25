import type { VaultContent } from "@/lib/domain/vault-model";
import type { Ctx, Http } from "./ctx";
import type { QueueStore } from "./queue-store";
import { bindQueue } from "./sync";
import { ensureVault, openVaultBlob } from "./vault";
import { NETWORK_MS, STORAGE_MS, within } from "./within";

/** Fixed codes, safe to show and to report: they name a step, never data. */
export type StepCode = "kode" | "kunci" | "sesi" | "antrean" | "pengaturan" | "waktu";

export type Start =
  | { kind: "ready"; ctx: Ctx; vault: VaultContent; pending: number }
  /** The person has to sign in; `noKey` means the session was fine but the key was not on this device. */
  | { kind: "sign-in"; noKey: boolean }
  | { kind: "stuck"; code: StepCode; problem: string };

export type StartDeps = { http: Http; loadKey: () => Promise<CryptoKey | null>; store: QueueStore };

const TEXT = {
  kunci: "Kunci di perangkat ini belum bisa dibaca. Coba lagi sebentar ya.",
  sesi: "Belum bisa terhubung ke server. Periksa koneksi, lalu coba lagi ya.",
  antrean: "Penyimpanan di perangkat ini belum bisa dibuka. Coba lagi sebentar ya.",
  pengaturan: "Belum bisa memuat pengaturanmu. Periksa koneksi, lalu coba lagi ya.",
} as const;

const stuck = (code: keyof typeof TEXT, problem: string = TEXT[code]): Start => ({ kind: "stuck", code, problem });

/** A request that takes too long counts as "no connection", so the usual offline fallback applies. */
const timed =
  (http: Http): Http =>
  (method, path, body) =>
    within(http(method, path, body) as ReturnType<typeof http<never>>, NETWORK_MS).catch(() => ({ ok: false as const, status: 0, error: "network" }));

/**
 * Everything the signed-in app needs before its first screen: key, session, queue, vault.
 * Always settles and never throws. The original error is dropped on purpose, because it could carry data.
 */
export async function startApp({ http, loadKey, store }: StartDeps): Promise<Start> {
  const quick = timed(http);
  let step: keyof typeof TEXT = "kunci";
  try {
    const key = await within(loadKey(), STORAGE_MS);
    step = "sesi";
    if (!key) {
      // A session nobody can use. End it, or /masuk would send the visitor straight back here.
      const out = await quick("POST", "/api/auth/logout");
      return out.ok || out.status === 401 ? { kind: "sign-in", noKey: true } : stuck("sesi");
    }
    const s = await quick<{ user_id: string }>("GET", "/api/auth/session");
    if (!s.ok && s.status === 401) return { kind: "sign-in", noKey: false };

    step = "antrean";
    const userId = s.ok ? s.data.user_id : await within(store.owner(), STORAGE_MS);
    if (typeof userId !== "string" || !userId) return stuck("sesi");
    await within(bindQueue(store, userId), STORAGE_MS);
    const copy = await within(store.vaultCopy(), STORAGE_MS);
    const pending = (await within(store.all(), STORAGE_MS)).length;

    step = "pengaturan";
    const ctx: Ctx = { http, key, userId };
    const fromCopy = async (): Promise<Start> => {
      const vault = copy ? await openVaultBlob(ctx, copy) : null;
      return vault ? { kind: "ready", ctx, vault, pending } : stuck("pengaturan");
    };
    // No connection a moment ago: do not wait for a second time limit when a copy is at hand.
    if (!s.ok && s.status === 0 && copy) return await fromCopy();
    const v = await ensureVault({ ...ctx, http: quick });
    if (v.ok) {
      // The copy only serves offline use, so failing to write it must not stop the app.
      await within(store.setVaultCopy(v.state.blob), STORAGE_MS).catch(() => undefined);
      return { kind: "ready", ctx, vault: v.state.content, pending };
    }
    if (v.reason === "unreadable")
      return stuck("pengaturan", "Pengaturanmu tidak bisa dibuka dengan kunci di perangkat ini. Coba keluar lalu masuk lagi dengan frasamu.");
    return v.reason === "network" ? await fromCopy() : stuck("pengaturan");
  } catch {
    return stuck(step);
  }
}
