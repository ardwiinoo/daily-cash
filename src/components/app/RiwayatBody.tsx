"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { nowDate } from "@/lib/client/clock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { loadAll, loadMonth } from "@/lib/client/entries";
import { categoryName, sorted } from "@/lib/domain/categories";
import { dayLabel, monthLabel, previousMonth, todayLocal, addDays, monthRange } from "@/lib/domain/dates";
import { filterEntries, groupByDay, type EntryView } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import { ArtNote, ArtSearch, Empty } from "./Empty";
import { EntryRows } from "./SkeletonParts";
import styles from "./app.module.css";
import { useFirst } from "./useFirst";

const EditSheet = dynamic(() => import("./EditSheet").then((m) => m.EditSheet), { ssr: false });

type Readable = EntryView & { content: NonNullable<EntryView["content"]> };
const isReadable = (e: EntryView): e is Readable => e.content !== null;

export function RiwayatBody() {
  const app = useApp();
  const today = todayLocal(nowDate());
  const [month, setMonth] = useState(today);
  const [entries, setEntries] = useState<EntryView[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  /** The server answered, so "nothing here" can be said with confidence. */
  const [known, setKnown] = useState(false);
  const [progress, setProgress] = useState(0);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | "in" | "out">("all");
  const [cat, setCat] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editing, setEditing] = useState<Readable | null>(null);

  const wide = query.trim() !== "" || cat !== "" || from !== "" || to !== "";
  const vaultCats = app.vault?.categories;
  const cats = useMemo(() => vaultCats ?? [], [vaultCats]);

  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!app.ctx) return;
    const mine = ++latest.current; // only the newest load may write to the screen
    setLoading(true);
    setProgress(0);
    const queue = await app.store.all();
    if (mine !== latest.current) return;
    const r = wide ? await loadAll(app.ctx, queue, setProgress) : await loadMonth(app.ctx, month, queue);
    if (mine !== latest.current) return;
    const unanswered = !r.ok || ("offline" in r && r.offline === true);
    setFailed(unanswered && navigator.onLine);
    setKnown(!unanswered);
    if (r.ok) setEntries(r.entries);
    setLoading(false);
  }, [app.ctx, app.store, month, wide]);

  useEffect(() => {
    // Loads on mount and whenever the month, the search scope, or the data (rev, pending) changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload, app.rev, app.pending]);

  const shown = useMemo(() => {
    const base = filterEntries(entries, { query, type, cat: cat || undefined, from: from || undefined, to: to || undefined }, cats);
    return wide ? base : base.filter((e) => e.occurredOn >= monthRange(month).from && e.occurredOn <= monthRange(month).to);
  }, [entries, query, type, cat, from, to, cats, wide, month]);
  const groups = groupByDay(shown);
  const first = useFirst(!loading);
  const narrowed = wide || type !== "all";
  const clearSearch = () => {
    setQuery("");
    setType("all");
    setCat("");
    setFrom("");
    setTo("");
  };
  const isCurrentMonth = monthRange(month).key === monthRange(today).key;
  const nextMonth = () => setMonth(addDays(monthRange(month).to, 1));

  return (
    <main className={`${styles.page} ${styles.enter}`}>
      <h1 className={styles.title}>Riwayat</h1>

      <Field label="Cari catatan, kategori, atau nominal" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      <div className={styles.row} role="group" aria-label="Jenis">
        <Chip tone="langit" pressed={type === "all"} onClick={() => setType("all")}>Semua</Chip>
        <Chip tone="mawar" pressed={type === "out"} onClick={() => setType("out")}>Keluar</Chip>
        <Chip tone="mint" pressed={type === "in"} onClick={() => setType("in")}>Masuk</Chip>
      </div>
      <details>
        <summary className={styles.label}>Filter lain</summary>
        <div className={styles.col}>
          <label className={styles.label} htmlFor="f-cat">Kategori</label>
          <select id="f-cat" className={styles.select} value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Semua kategori</option>
            {sorted(cats).map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.archived ? " (arsip)" : ""}</option>
            ))}
          </select>
          <Field label="Dari tanggal" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="Sampai tanggal" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </details>

      {wide ? (
        <p className={styles.muted} role="status">{loading ? `Mencari… ${progress} catatan sudah dibuka.` : `Mencari di semua catatan, ${shown.length} cocok.`}</p>
      ) : (
        <div className={styles.dayhead}>
          <Button variant="ghost" onClick={() => setMonth(previousMonth(month))} aria-label="Bulan sebelumnya">‹</Button>
          <h2 className={styles.heading}>{monthLabel(month)}</h2>
          <Button variant="ghost" onClick={nextMonth} disabled={isCurrentMonth} aria-label="Bulan berikutnya">›</Button>
        </div>
      )}

      {!app.online ? <p className={styles.notice}>Kamu sedang offline. Yang tampil hanya catatan yang menunggu terkirim.</p> : null}
      {failed && !loading ? (
        <div className={styles.col}>
          <p role="alert" className={styles.error}>Belum bisa memuat riwayat. Coba lagi sebentar lagi ya.</p>
          <div className={styles.row}><Button variant="secondary" onClick={() => void reload()}>Coba lagi</Button></div>
        </div>
      ) : null}

      <div className={`${styles.region} ${first ? styles.first : ""}`} aria-busy={loading}>
      {loading && groups.length === 0 ? <EntryRows /> : null}
      {!loading && known && groups.length === 0 ? (
        narrowed ? (
          <Empty art={<ArtSearch />} text="Tidak ada catatan yang cocok.">
            <Button variant="secondary" onClick={clearSearch}>Hapus pencarian</Button>
          </Empty>
        ) : (
          <Empty art={<ArtNote />} text="Belum ada catatan di bulan ini.">
            <Link href="/" className={styles.linkButton}>Catat sekarang</Link>
          </Empty>
        )
      ) : null}

      {groups.map((g) => (
        <section key={g.date} aria-labelledby={`d-${g.date}`}>
          <div className={styles.dayhead}>
            <h2 id={`d-${g.date}`}>{dayLabel(g.date, today)}</h2>
            <span className={styles.totals}>
              {g.expense > 0 ? `Keluar Rp ${formatRupiah(g.expense)}` : ""}
              {g.expense > 0 && g.income > 0 ? " · " : ""}
              {g.income > 0 ? `Masuk Rp ${formatRupiah(g.income)}` : ""}
            </span>
          </div>
          <ul className={styles.list}>
            {g.entries.map((e) => {
              if (!isReadable(e))
                return (
                  <li key={e.id}>
                    <p className={styles.muted}>Catatan tidak bisa dibuka di perangkat ini.</p>
                  </li>
                );
              const out = e.content.type === "out";
              return (
                <li key={e.id}>
                  <button type="button" className={styles.entry} onClick={() => setEditing(e)}>
                    <span className={styles.entryText}>
                      <span>{categoryName(cats, e.content.cat)}</span>
                      {e.content.note ? <span className={styles.entryNote}>{e.content.note}</span> : null}
                      {e.pending ? <span className={styles.pending}>Menunggu terkirim</span> : null}
                    </span>
                    <span className={out ? styles.out : styles.in}>
                      <span className={styles.sr}>{out ? "Keluar " : "Masuk "}</span>
                      {out ? "−" : "+"}Rp {formatRupiah(e.content.amt)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>

      {editing ? <EditSheet entry={editing} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}

