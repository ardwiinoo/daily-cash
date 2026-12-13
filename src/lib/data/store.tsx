"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/client-api";
import { decryptEntry, decryptVault, encryptEntry, encryptVault } from "@/lib/crypto/aead";
import { fromB64u, toB64u } from "@/lib/crypto/encoding";
import { loadAccount, type StoredAccount } from "@/lib/crypto/keystore";
import { chunkRange, isFuture, isValidDate, localIso, monthKeyOf, monthRange, todayLocal } from "@/lib/domain/dates";
import { dueEntries } from "@/lib/domain/subscriptions";
import type { Category } from "@/lib/domain/categories";
import { sortEntries, type Entry } from "@/lib/domain/history";
import { defaultVault, normalizeVault, type VaultData } from "@/lib/domain/vault-model";
import { cacheVault, clearCache, readCachedVault } from "./cache";
import { loadOffline, queueHint } from "./offline";
import type { FlushResult, Transport } from "./sync";

export type EntryInput = { id?: string; occurredOn: string; amt: number; type: "in" | "out"; cat: string; note: string; ts?: string };
export const NOTE_MAX = 200;

type Status = "loading" | "ready" | "nokey" | "error";

type DataCtx = {
  status: Status;
  userId: string;
  authLookup?: string;
  vault: VaultData;
  categories: Category[];
  online: boolean;
  pendingCount: number;
  /** null = bulan belum dimuat */
  entriesFor: (month: string) => Entry[] | null;
  findEntry: (id: string) => Entry | undefined;
  loadMonth: (month: string) => Promise<void>;
  loadMonths: (months: string[]) => Promise<void>;
  /** true bila pemuatan terakhir bulan itu gagal (jaringan/server) */
  monthFailed: (month: string) => boolean;
  saveEntry: (input: EntryInput) => Promise<Entry>;
  removeEntry: (id: string) => Promise<Entry | undefined>;
  updateVault: (mutator: (v: VaultData) => VaultData) => Promise<void>;
  fetchAll: () => Promise<Entry[]>;
  resetAfterWipe: () => Promise<void>;
  flush: () => Promise<void>;
  retry: () => void;
};

const Ctx = createContext<DataCtx | null>(null);

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useData harus dipakai di dalam <DataProvider>");
  return c;
}

const transport: Transport = (m, u, b) => api(m, u, b);

export function DataProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const accountRef = useRef<StoredAccount | null>(null);
  const [account, setAccount] = useState<StoredAccount | null>(null);
  const [vault, setVaultState] = useState<VaultData>(defaultVault);
  const vaultRef = useRef<VaultData>(vault);
  const versionRef = useRef(0);
  const mutators = useRef<Array<(v: VaultData) => VaultData>>([]);
  const persisting = useRef<Promise<void> | null>(null);

  const [server, setServer] = useState<Record<string, Entry[]>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [puts, setPuts] = useState<Record<string, Entry>>({});
  const [deletes, setDeletes] = useState<Record<string, true>>({});
  const putsRef = useRef(puts);
  const deletesRef = useRef(deletes);
  const [online, setOnline] = useState(true);

  const setVault = useCallback((v: VaultData) => {
    vaultRef.current = v;
    setVaultState(v);
  }, []);

  // ---------- vault ----------

  const openVaultBlob = useCallback(async (blobB64: string): Promise<VaultData> => {
    const acc = accountRef.current!;
    return normalizeVault(await decryptVault(acc.encKey, acc.userId, fromB64u(blobB64)!));
  }, []);

  const persistVault = useCallback(async () => {
    if (persisting.current) return persisting.current;
    const run = async () => {
      const acc = accountRef.current;
      if (!acc) return;
      for (let attemptNo = 0; attemptNo < 6 && mutators.current.length > 0; attemptNo++) {
        const batch = [...mutators.current];
        const sealed = await encryptVault(acc.encKey, acc.userId, vaultRef.current);
        const res = await api<{ version: number; blob?: string }>("PUT", "/api/vault", { blob: toB64u(sealed), expectedVersion: versionRef.current });
        if (res.ok) {
          versionRef.current = res.data.version;
          mutators.current.splice(0, batch.length);
          await cacheVault({ blob: sealed, version: res.data.version }).catch(() => {});
          continue;
        }
        if (res.status === 409) {
          // Perangkat lain mengubah lebih dulu: ambil versi terbaru lalu terapkan ulang perubahan kita (bukan menimpa).
          const body = (await api<{ version: number; blob: string | null }>("GET", "/api/vault"));
          if (!body.ok) return;
          versionRef.current = body.data.version;
          let base = body.data.blob ? await openVaultBlob(body.data.blob) : defaultVault();
          for (const m of mutators.current) {
            try {
              base = m(base);
            } catch {
              // perubahan yang tak lagi berlaku (mis. nama kategori bentrok dengan perangkat lain) dilewati
            }
          }
          setVault(base);
          continue;
        }
        return; // jaringan/server: coba lagi nanti, perubahan tetap tersimpan di memori
      }
    };
    persisting.current = run().finally(() => {
      persisting.current = null;
    });
    return persisting.current;
  }, [openVaultBlob, setVault]);

  const updateVault = useCallback(
    async (mutator: (v: VaultData) => VaultData) => {
      setVault(mutator(vaultRef.current));
      mutators.current.push(mutator);
      await persistVault();
    },
    [persistVault, setVault],
  );

  // ---------- entri ----------

  const decryptRows = useCallback(async (rows: Array<{ id: string; occurredOn: string; ciphertext: string; keyVersion: number }>): Promise<Entry[]> => {
    const acc = accountRef.current!;
    const out: Entry[] = [];
    for (const r of rows) {
      try {
        const p = await decryptEntry(acc.encKey, { userId: acc.userId, entryId: r.id, keyVersion: r.keyVersion }, fromB64u(r.ciphertext)!);
        out.push({ id: r.id, occurredOn: r.occurredOn, amt: p.amt, type: p.type, cat: p.cat, note: p.note, ts: p.ts });
      } catch {
        // baris yang tidak lolos autentikasi (diubah/dipindah) dilewati, tidak pernah ditampilkan
      }
    }
    return out;
  }, []);

  const fetchRange = useCallback(
    async (from: string, to: string): Promise<Entry[] | null> => {
      const res = await api<{ entries: Array<{ id: string; occurredOn: string; ciphertext: string; keyVersion: number }> }>(
        "GET",
        `/api/entries?from=${from}&to=${to}`,
      );
      if (!res.ok) return null;
      return decryptRows(res.data.entries);
    },
    [decryptRows],
  );

  const loadMonth = useCallback(
    async (month: string) => {
      const { from, to } = monthRange(month);
      const rows = await fetchRange(from, to);
      if (rows) setServer((s) => ({ ...s, [month]: rows }));
      setFailed((f) => (f[month] === !rows ? f : { ...f, [month]: !rows }));
    },
    [fetchRange],
  );

  /** Muat beberapa bulan berurutan dengan SATU permintaan (rentang <= 400 hari) lalu pecah per bulan. */
  const loadMonths = useCallback(
    async (months: string[]) => {
      const sorted = [...months].sort();
      const from = monthRange(sorted[0]).from;
      const to = monthRange(sorted[sorted.length - 1]).to;
      const rows = await fetchRange(from, to);
      if (rows) {
        setServer((s) => {
          const next = { ...s };
          for (const m of sorted) next[m] = rows.filter((e) => monthKeyOf(e.occurredOn) === m);
          return next;
        });
      }
      setFailed((f) => {
        const next = { ...f };
        for (const m of sorted) next[m] = !rows;
        return next;
      });
    },
    [fetchRange],
  );

  const applyFlush = useCallback(
    (r: FlushResult) => {
      if (r.putOk.length || r.deleted.length || r.dropped.length) {
        const doneIds = new Set([...r.putOk, ...r.deleted, ...r.dropped.map((d) => d.entryId)]);
        const donePuts = r.putOk.map((id) => putsRef.current[id]).filter(Boolean);
        setServer((s) => {
          const next: Record<string, Entry[]> = {};
          for (const [m, list] of Object.entries(s)) next[m] = list.filter((e) => !doneIds.has(e.id));
          for (const p of donePuts) {
            const m = monthKeyOf(p.occurredOn);
            if (next[m]) next[m] = [...next[m], { ...p, pending: false }];
          }
          return next;
        });
        setPuts((p) => {
          const n = { ...p };
          for (const id of doneIds) delete n[id];
          putsRef.current = n;
          return n;
        });
        setDeletes((d) => {
          const n = { ...d };
          for (const id of doneIds) delete n[id];
          deletesRef.current = n;
          return n;
        });
      }
      if (r.dropped.length) toast({ message: `${r.dropped.length} catatan ditolak server dan tidak disimpan: ${r.dropped[0].error}` });
      if (r.blocked === "auth") toast({ message: "Sesi berakhir. Masuk lagi untuk menyinkronkan catatan yang tertunda." });
      setOnline(r.blocked !== "network");
    },
    [toast],
  );

  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelay = useRef(4000);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const flush = useCallback(async () => {
    if (!accountRef.current) return;
    if (queueHint.get() === "0") return; // antrean diketahui kosong: modul antrean tidak perlu dimuat
    const o = await loadOffline();
    const r = await o.flushQueue(transport);
    applyFlush(r);
    if (r.blocked === null) {
      // semua operasi terkirim: tandai antrean kosong (periksa dulu, bisa ada operasi baru selagi mengirim)
      if ((await o.queueAll()).length === 0) queueHint.set("0");
    }
    if (r.blocked === "network") {
      // coba lagi dengan jeda bertambah (4 dtk sampai 30 dtk) supaya catatan tertunda cepat terkirim saat sinyal pulih
      if (!retryTimer.current) {
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          void flushRef.current();
        }, retryDelay.current);
        retryDelay.current = Math.min(retryDelay.current * 2, 30_000);
      }
    } else {
      retryDelay.current = 4000;
    }
  }, [applyFlush]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const mergePuts = (next: Record<string, Entry>) => {
    putsRef.current = next;
    setPuts(next);
  };
  const mergeDeletes = (next: Record<string, true>) => {
    deletesRef.current = next;
    setDeletes(next);
  };

  const saveEntry = useCallback(
    async (input: EntryInput): Promise<Entry> => {
      const acc = accountRef.current;
      if (!acc) throw new Error("Kunci belum siap");
      if (!isValidDate(input.occurredOn)) throw new Error("Tanggal tidak valid.");
      if (isFuture(input.occurredOn)) throw new Error("Tanggal tidak boleh di masa depan.");
      if (!Number.isSafeInteger(input.amt) || input.amt <= 0) throw new Error("Nominal harus lebih dari 0.");
      if ([...input.note].length > NOTE_MAX) throw new Error(`Catatan maksimal ${NOTE_MAX} karakter.`);
      const entry: Entry = { id: input.id ?? crypto.randomUUID(), occurredOn: input.occurredOn, amt: input.amt, type: input.type, cat: input.cat, note: input.note.trim(), ts: input.ts ?? localIso() };
      const sealed = await encryptEntry(acc.encKey, { userId: acc.userId, entryId: entry.id }, { v: 1, amt: entry.amt, type: entry.type, cat: entry.cat, note: entry.note, ts: entry.ts });
      queueHint.set("1");
      const o = await loadOffline();
      await o.queuePut({ entryId: entry.id, kind: "put", occurredOn: entry.occurredOn, sealed, seq: o.nextSeq() });
      mergePuts({ ...putsRef.current, [entry.id]: entry });
      const d = { ...deletesRef.current };
      delete d[entry.id];
      mergeDeletes(d);
      void flush();
      return entry;
    },
    [flush],
  );

  const view = useCallback(
    (month: string): Entry[] | null => {
      const base = server[month];
      if (!base) return null;
      const putsHere = Object.values(puts).filter((p) => monthKeyOf(p.occurredOn) === month);
      const server2 = base.filter((e) => !puts[e.id]); // salinan lama yang sedang ditimpa (termasuk pindah bulan)
      const merged = [...server2.filter((e) => !deletes[e.id]), ...putsHere.filter((p) => !deletes[p.id]).map((p) => ({ ...p, pending: true }))];
      // tagihan langganan yang sudah jatuh tempo ikut dihitung sebagai pengeluaran (tidak ada di server)
      return sortEntries([...merged, ...dueEntries(vault.subs, month, todayLocal())]);
    },
    [server, puts, deletes, vault.subs],
  );

  const findEntry = useCallback(
    (id: string): Entry | undefined => {
      if (puts[id]) return deletes[id] ? undefined : { ...puts[id], pending: true };
      if (deletes[id]) return undefined;
      for (const list of Object.values(server)) {
        const e = list.find((x) => x.id === id);
        if (e) return e;
      }
      return undefined;
    },
    [server, puts, deletes],
  );

  const removeEntry = useCallback(
    async (id: string): Promise<Entry | undefined> => {
      const cur = findEntry(id);
      queueHint.set("1");
      const o = await loadOffline();
      await o.queuePut({ entryId: id, kind: "delete", seq: o.nextSeq() });
      const p = { ...putsRef.current };
      delete p[id];
      mergePuts(p);
      mergeDeletes({ ...deletesRef.current, [id]: true });
      void flush();
      return cur;
    },
    [findEntry, flush],
  );

  const fetchAll = useCallback(async (): Promise<Entry[]> => {
    await flush();
    const b = await api<{ min: string | null; max: string | null }>("GET", "/api/entries/bounds");
    if (!b.ok) throw new Error("Tidak bisa mengambil data. Periksa sinyal.");
    const all: Entry[] = [];
    if (b.data.min && b.data.max) {
      for (const c of chunkRange(b.data.min, b.data.max)) {
        const rows = await fetchRange(c.from, c.to);
        if (!rows) throw new Error("Tidak bisa mengambil data. Periksa sinyal.");
        all.push(...rows);
      }
    }
    const pendingPutsList = Object.values(putsRef.current);
    const ids = new Set(pendingPutsList.map((p) => p.id));
    return sortEntries([...all.filter((e) => !ids.has(e.id) && !deletesRef.current[e.id]), ...pendingPutsList.filter((p) => !deletesRef.current[p.id])]);
  }, [fetchRange, flush]);

  const resetAfterWipe = useCallback(async () => {
    if (queueHint.get() !== "0") await loadOffline().then((o) => o.queueClear()).catch(() => {});
    queueHint.set("0");
    await clearCache().catch(() => {});
    mutators.current = [];
    versionRef.current = 0;
    setServer({});
    mergePuts({});
    mergeDeletes({});
    setVault(defaultVault());
  }, [setVault]);

  // ---------- muat awal ----------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatus("loading");
      let acc: StoredAccount | null = null;
      try {
        acc = await loadAccount();
      } catch {
        acc = null;
      }
      if (!acc) {
        if (!cancelled) setStatus("nokey");
        return;
      }
      accountRef.current = acc;
      setAccount(acc);

      // vault: dari server; bila offline, dari salinan terenkripsi terakhir
      let v: VaultData | null = null;
      const res = await api<{ version: number; blob: string | null }>("GET", "/api/vault");
      if (res.ok) {
        versionRef.current = res.data.version;
        try {
          v = res.data.blob ? await openVaultBlob(res.data.blob) : defaultVault();
          if (res.data.blob) await cacheVault({ blob: fromB64u(res.data.blob)!, version: res.data.version }).catch(() => {});
        } catch {
          if (!cancelled) setStatus("error");
          return;
        }
      } else if (res.status === 0) {
        const c = await readCachedVault().catch(() => null);
        if (c) {
          versionRef.current = c.version;
          v = normalizeVault(await decryptVault(acc.encKey, acc.userId, c.blob).catch(() => null));
          setOnline(false);
        }
      } else if (res.status === 401) {
        if (!cancelled) setStatus("nokey");
        return;
      }
      if (!v) {
        if (!cancelled) setStatus("error");
        return;
      }

      // antrean yang tertunda dari sesi sebelumnya: dekripsi untuk ditampilkan
      const ops = queueHint.get() === "0" ? [] : await loadOffline().then((o) => o.queueAll()).catch(() => []);
      queueHint.set(ops.length > 0 ? "1" : "0");
      const p: Record<string, Entry> = {};
      const d: Record<string, true> = {};
      for (const op of ops) {
        if (op.kind === "delete") d[op.entryId] = true;
        else {
          const [e] = await decryptRows([{ id: op.entryId, occurredOn: op.occurredOn, ciphertext: toB64u(op.sealed), keyVersion: 1 }]);
          if (e) p[op.entryId] = e;
        }
      }
      if (cancelled) return;
      setVault(v);
      mergePuts(p);
      mergeDeletes(d);
      setStatus("ready");
      void flush();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // kirim ulang saat kembali daring, saat tab aktif lagi, dan berkala selama ada yang tertunda
  const pendingCount = Object.keys(puts).length + Object.keys(deletes).length;
  useEffect(() => {
    if (status !== "ready") return;
    const kick = () => {
      void flush();
      if (mutators.current.length > 0) void persistVault();
    };
    window.addEventListener("online", kick);
    document.addEventListener("visibilitychange", kick);
    const t = setInterval(() => {
      if (pendingCount > 0 || mutators.current.length > 0) kick();
    }, 15_000);
    return () => {
      window.removeEventListener("online", kick);
      document.removeEventListener("visibilitychange", kick);
      clearInterval(t);
    };
  }, [status, flush, persistVault, pendingCount]);

  const value = useMemo<DataCtx>(
    () => ({
      status,
      userId: account?.userId ?? "",
      authLookup: account?.authLookup,
      vault,
      categories: vault.categories,
      online,
      pendingCount,
      entriesFor: view,
      findEntry,
      loadMonth,
      loadMonths,
      monthFailed: (m: string) => failed[m] === true,
      saveEntry,
      removeEntry,
      updateVault,
      fetchAll,
      resetAfterWipe,
      flush,
      retry: () => setAttempt((n) => n + 1),
    }),
    [status, account, vault, online, pendingCount, view, findEntry, loadMonth, loadMonths, failed, saveEntry, removeEntry, updateVault, fetchAll, resetAfterWipe, flush],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
