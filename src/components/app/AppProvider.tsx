"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import type { Start, StepCode } from "@/lib/client/bootstrap";
import type { Ctx } from "@/lib/client/ctx";
import { toSignIn } from "@/lib/client/navigate";
import type { QueueStore } from "@/lib/client/queue-store";
import type { Mutation, mutateVault } from "@/lib/client/vault";
import { backoffSeconds, type QueueOp } from "@/lib/domain/queue";
import type { VaultContent } from "@/lib/domain/vault-model";

const libs = () => import("@/lib/client/libs");

/** Past this, something is wrong no matter which step is slow. Leaves room to stay under 20 s on screen. */
export const START_LIMIT_MS = 18_000;

export const CODE_NOT_LOADED = "Sebagian aplikasi belum termuat. Periksa koneksi, lalu coba lagi ya.";

type Status = "loading" | "ready" | "stuck";
type Change = Parameters<typeof mutateVault>[1];

export type App = {
  status: Status;
  /** Why the app cannot continue, in words for the user. */
  problem: string;
  /** Which step failed; a fixed word that is safe to show. */
  code: StepCode | "";
  /** The data cannot be read with the key on this device. */
  wrongKey: boolean;
  ctx: Ctx | null;
  vault: VaultContent | null;
  online: boolean;
  pending: number;
  /** Goes up whenever the server's data may have changed (a replay finished). */
  rev: number;
  /** Only there once `status` is "ready", which is when screens are rendered. */
  store: QueueStore;
  changeVault: (fn: Change) => Promise<Mutation>;
  save: (op: QueueOp) => Promise<void>;
  syncNow: () => Promise<void>;
  /** Receipts can be scanned on this server. */
  scan: boolean;
};

const Context = createContext<App | null>(null);

export function useApp(): App {
  const v = useContext(Context);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

export function AppProvider({ scan = false, children }: { scan?: boolean; children: ReactNode }) {
  const toast = useToast();
  const [status, setStatus] = useState<Status>("loading");
  const [failure, setFailure] = useState<{ code: StepCode | ""; problem: string; wrongKey: boolean }>({ code: "", problem: "", wrongKey: false });
  const [store, setStore] = useState<QueueStore | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [vault, setVault] = useState<VaultContent | null>(null);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [rev, setRev] = useState(0);
  const ctxRef = useRef<Ctx | null>(null);
  const storeRef = useRef<QueueStore | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const again = useRef<() => void>(() => undefined);

  const changeVault = useCallback(
    async (fn: Change) => {
      const c = ctxRef.current;
      if (!c) return { ok: false, reason: "failed" } as const;
      const { mutateVault } = await libs();
      const r = await mutateVault(c, fn);
      if (r.ok) {
        setVault(r.state.content);
        await storeRef.current?.setVaultCopy(r.state.blob);
      }
      return r;
    },
    [],
  );

  const syncNow = useCallback(async () => {
    const c = ctxRef.current;
    const q = storeRef.current;
    if (!c || !q) return;
    clearTimeout(retry.current);
    const { replay, sendGuideClosed } = await libs();
    void sendGuideClosed(changeVault, q).catch(() => undefined);
    const r = await replay(c, q);
    const left = (await q.all()).length;
    setPending(left);
    if (r.sent > 0 || r.dropped.length > 0) setRev((n) => n + 1);
    if (r.dropped.length > 0) toast("Ada catatan yang ditolak server, jadi tidak tersimpan.");
    if (left > 0 && r.kept > 0) {
      const wait = backoffSeconds(attempt.current++);
      retry.current = setTimeout(() => again.current(), wait * 1000);
    } else attempt.current = 0;
  }, [toast, changeVault]);

  useEffect(() => {
    again.current = () => void syncNow().catch(() => undefined);
  }, [syncNow]);

  useEffect(() => {
    // Set once an outcome is on screen (or the provider is gone); anything that arrives later is ignored.
    let settled = false;
    const finish = (r: Start) => {
      if (settled) return;
      // Leaving the page: the limit below keeps running in case the navigation never happens.
      if (r.kind === "sign-in") return toSignIn(r.noKey);
      settled = true;
      clearTimeout(limit);
      if (r.kind === "stuck") {
        setFailure({ code: r.code, problem: r.problem, wrongKey: r.wrongKey ?? false });
        return setStatus("stuck");
      }
      ctxRef.current = r.ctx;
      setCtx(r.ctx);
      setStore(storeRef.current);
      setVault(r.vault);
      setOnline(navigator.onLine);
      setPending(r.pending);
      setStatus("ready");
      again.current();
    };
    const limit = setTimeout(
      () => finish({ kind: "stuck", code: "waktu", problem: "Kas Harian butuh waktu terlalu lama untuk terbuka. Periksa koneksi, lalu coba lagi ya." }),
      START_LIMIT_MS,
    );
    libs()
      .then(({ startApp, loadKey, indexedDbQueueStore }) => startApp({ http: api, loadKey, store: (storeRef.current ??= indexedDbQueueStore()) }))
      .then(finish)
      .catch(() => finish({ kind: "stuck", code: "kode", problem: CODE_NOT_LOADED }));
    return () => {
      settled = true;
      clearTimeout(limit);
      clearTimeout(retry.current);
    };
  }, []);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      again.current();
    };
    const off = () => setOnline(false);
    const visible = () => {
      if (document.visibilityState === "visible") again.current();
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  const save = useCallback(
    async (op: QueueOp) => {
      const q = storeRef.current;
      if (!q) throw new Error("save before ready");
      const { enqueueOp } = await libs();
      await enqueueOp(q, op);
      setPending((await q.all()).length);
      again.current();
    },
    [],
  );

  const value = useMemo<App>(
    () => ({ status, ...failure, ctx, vault, online, pending, rev, store: store!, changeVault, save, syncNow, scan }),
    [status, failure, ctx, vault, online, pending, rev, store, changeVault, save, syncNow, scan],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
