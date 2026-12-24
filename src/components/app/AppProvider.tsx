"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import type { Ctx } from "@/lib/client/ctx";
import { indexedDbQueueStore, type QueueStore } from "@/lib/client/queue-store";
import type { Mutation, mutateVault } from "@/lib/client/vault";
import { backoffSeconds, type QueueOp } from "@/lib/domain/queue";
import type { VaultContent } from "@/lib/domain/vault-model";

const libs = () => import("@/lib/client/libs");

type Status = "loading" | "ready" | "stuck";
type Change = Parameters<typeof mutateVault>[1];

export type App = {
  status: Status;
  /** Why the app cannot continue, in words for the user. */
  problem: string;
  ctx: Ctx | null;
  vault: VaultContent | null;
  online: boolean;
  pending: number;
  /** Goes up whenever the server's data may have changed (a replay finished). */
  rev: number;
  store: QueueStore;
  changeVault: (fn: Change) => Promise<Mutation>;
  save: (op: QueueOp) => Promise<void>;
  syncNow: () => Promise<void>;
};

const Context = createContext<App | null>(null);

export function useApp(): App {
  const v = useContext(Context);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const store = useMemo(() => indexedDbQueueStore(), []);
  const [status, setStatus] = useState<Status>("loading");
  const [problem, setProblem] = useState("");
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [vault, setVault] = useState<VaultContent | null>(null);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [rev, setRev] = useState(0);
  const ctxRef = useRef<Ctx | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const again = useRef<() => void>(() => undefined);

  const syncNow = useCallback(async () => {
    const c = ctxRef.current;
    if (!c) return;
    clearTimeout(retry.current);
    const { replay } = await libs();
    const r = await replay(c, store);
    const left = (await store.all()).length;
    setPending(left);
    if (r.sent > 0 || r.dropped.length > 0) setRev((n) => n + 1);
    if (r.dropped.length > 0) toast("Ada catatan yang ditolak server, jadi tidak tersimpan.");
    if (left > 0 && r.kept > 0) {
      const wait = backoffSeconds(attempt.current++);
      retry.current = setTimeout(() => again.current(), wait * 1000);
    } else attempt.current = 0;
  }, [store, toast]);

  useEffect(() => {
    again.current = () => void syncNow();
  }, [syncNow]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { loadKey, bindQueue, ensureVault, openVaultBlob } = await libs();
      const key = await loadKey().catch(() => null);
      if (!key) return router.replace("/masuk");
      const s = await api<{ user_id: string }>("GET", "/api/auth/session");
      if (!alive) return;
      if (!s.ok && s.status === 401) return router.replace("/masuk");
      const userId = s.ok ? s.data.user_id : await store.owner();
      if (!userId) {
        setProblem("Butuh koneksi untuk membuka Kas Harian pertama kali di perangkat ini.");
        return setStatus("stuck");
      }
      const c: Ctx = { http: api, key, userId };
      await bindQueue(store, userId);
      let content: VaultContent | null = null;
      const v = await ensureVault(c);
      if (v.ok) {
        content = v.state.content;
        await store.setVaultCopy(v.state.blob);
      } else if (v.reason === "network") {
        const copy = await store.vaultCopy();
        content = copy ? await openVaultBlob(c, copy) : null;
      } else if (v.reason === "unreadable") {
        setProblem("Pengaturanmu tidak bisa dibuka dengan kunci di perangkat ini. Coba keluar lalu masuk lagi dengan frasamu.");
        return setStatus("stuck");
      }
      if (!content) {
        setProblem("Belum bisa memuat pengaturanmu. Periksa koneksi lalu muat ulang.");
        return setStatus("stuck");
      }
      if (!alive) return;
      ctxRef.current = c;
      setCtx(c);
      setVault(content);
      setOnline(navigator.onLine);
      setPending((await store.all()).length);
      setStatus("ready");
      void syncNow();
    })();
    return () => {
      alive = false;
      clearTimeout(retry.current);
    };
  }, [router, store, syncNow]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      void syncNow();
    };
    const off = () => setOnline(false);
    const visible = () => {
      if (document.visibilityState === "visible") void syncNow();
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [syncNow]);

  const changeVault = useCallback(
    async (fn: Change) => {
      const c = ctxRef.current;
      if (!c) return { ok: false, reason: "failed" } as const;
      const { mutateVault } = await libs();
      const r = await mutateVault(c, fn);
      if (r.ok) {
        setVault(r.state.content);
        await store.setVaultCopy(r.state.blob);
      }
      return r;
    },
    [store],
  );

  const save = useCallback(
    async (op: QueueOp) => {
      const { enqueueOp } = await libs();
      await enqueueOp(store, op);
      setPending((await store.all()).length);
      void syncNow();
    },
    [store, syncNow],
  );

  const value = useMemo<App>(
    () => ({ status, problem, ctx, vault, online, pending, rev, store, changeVault, save, syncNow }),
    [status, problem, ctx, vault, online, pending, rev, store, changeVault, save, syncNow],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
