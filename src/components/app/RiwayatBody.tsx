"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { nowDate } from "@/lib/client/clock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { MonthNav } from "@/components/MonthNav";
import { loadAll, loadMonth } from "@/lib/client/entries";
import { categoryName } from "@/lib/domain/categories";
import { dateShort, dayLabel, monthLabel, previousMonth, todayLocal, addDays, monthRange } from "@/lib/domain/dates";
import { filterEntries, groupByDay, type EntryView } from "@/lib/domain/history";
import { useApp } from "./AppProvider";
import { CategoryBadge } from "./Badge";
import { ArtNote, ArtSearch, Empty } from "./Empty";
import { type Filter, NO_FILTER } from "./filter";
import { MoneyTitle, spoken, useMoney } from "./money";
import { type Readable, RemoveEntry } from "./RemoveEntry";
import { EntryRows } from "./SkeletonParts";
import { SwipeRow } from "./SwipeRow";
import styles from "./app.module.css";
import { useFirst } from "./useFirst";

const FilterSheet = dynamic(() => import("./FilterSheet").then((m) => m.FilterSheet), { ssr: false });
const EditSheet = dynamic(() => import("./EditSheet").then((m) => m.EditSheet), { ssr: false });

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
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [editing, setEditing] = useState<Readable | null>(null);
  const [swiped, setSwiped] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Readable | null>(null);
  const { hidden, rp, text } = useMoney();

  const { cat, from, to } = filter;
  const active = [cat, from, to].filter(Boolean).length;
  const wide = query.trim() !== "" || active > 0;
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
    setFilter(NO_FILTER);
  };
  const isCurrentMonth = monthRange(month).key === monthRange(today).key;
  const nextMonth = () => setMonth(addDays(monthRange(month).to, 1));

  return (
    <main className={`${styles.page} ${styles.wide} ${styles.enter}`}>
      <MoneyTitle>Riwayat</MoneyTitle>

      <div className={styles.split}>
      <div className={styles.side}>
      <div className={styles.search}>
        <div className={styles.grow}>
          <Field label="Cari catatan" placeholder="Isi atau nominal" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        <Button variant="secondary" className={styles.withIcon} onClick={() => setFiltering(true)}>
          <Icon name="filter" className={styles.icon} />
          {active > 0 ? `Filter (${active})` : "Filter"}
        </Button>
      </div>
      <div className={styles.row} role="group" aria-label="Jenis">
        <Chip pressed={type === "all"} onClick={() => setType("all")}>Semua</Chip>
        <Chip tone="mawar" pressed={type === "out"} onClick={() => setType("out")}>Keluar</Chip>
        <Chip tone="mint" pressed={type === "in"} onClick={() => setType("in")}>Masuk</Chip>
      </div>
      {active > 0 ? (
        <div className={styles.row} role="group" aria-label="Filter aktif">
          {cat ? <ActiveFilter text={categoryName(cats, cat)} onRemove={() => setFilter({ ...filter, cat: "" })} /> : null}
          {from ? <ActiveFilter text={`Dari ${dateShort(from)}`} onRemove={() => setFilter({ ...filter, from: "" })} /> : null}
          {to ? <ActiveFilter text={`Sampai ${dateShort(to)}`} onRemove={() => setFilter({ ...filter, to: "" })} /> : null}
        </div>
      ) : null}

      {wide ? (
        <p className={styles.muted} role="status">{loading ? `Mencari… ${progress} catatan sudah dibuka.` : `Mencari di semua catatan, ${shown.length} cocok.`}</p>
      ) : (
        <MonthNav onPrevious={() => setMonth(previousMonth(month))} onNext={nextMonth} nextDisabled={isCurrentMonth}>
          <h2 className={styles.heading}>{monthLabel(month)}</h2>
        </MonthNav>
      )}

      {!app.online ? <p className={styles.notice}>Kamu sedang offline. Yang tampil hanya catatan yang menunggu terkirim.</p> : null}
      {failed && !loading ? (
        <div className={styles.col}>
          <p role="alert" className={styles.error}>Belum bisa memuat riwayat. Coba lagi sebentar lagi ya.</p>
          <div className={styles.row}><Button variant="secondary" onClick={() => void reload()}>Coba lagi</Button></div>
        </div>
      ) : null}

      </div>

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
        <section key={g.date} className={styles.day} aria-labelledby={`d-${g.date}`}>
          <div className={styles.dayhead}>
            <h2 id={`d-${g.date}`}>{dayLabel(g.date, today)}</h2>
            <span className={styles.totals}>
              {g.expense > 0 ? <>Keluar {rp(g.expense)}</> : null}
              {g.expense > 0 && g.income > 0 ? " · " : ""}
              {g.income > 0 ? <>Masuk {rp(g.income)}</> : null}
            </span>
          </div>
          <ul className={styles.card}>
            {g.entries.map((e) => {
              if (!isReadable(e))
                return (
                  <li key={e.id}>
                    <p className={`${styles.muted} ${styles.cardRow}`}>Catatan tidak bisa dibuka di perangkat ini.</p>
                  </li>
                );
              const out = e.content.type === "out";
              return (
                <li key={e.id}>
                  <SwipeRow
                    open={swiped === e.id}
                    onOpen={(o) => setSwiped((id) => (o ? e.id : id === e.id ? null : id))}
                    onTap={() => setEditing(e)}
                    onEdit={() => setEditing(e)}
                    onDelete={() => setRemoving(e)}
                    name={`${categoryName(cats, e.content.cat)} ${spoken(text(e.content.amt))}`}
                  >
                    <span className={styles.withBadge}>
                    <CategoryBadge cats={cats} id={e.content.cat} />
                    <span className={styles.entryText}>
                      <span>{categoryName(cats, e.content.cat)}</span>
                      {e.content.note ? <span className={styles.entryNote}>{e.content.note}</span> : null}
                      {e.pending ? <span className={styles.pending}>Menunggu terkirim</span> : null}
                    </span>
                    </span>
                    <span className={out ? styles.out : styles.in}>
                      <span className={styles.sr}>{out ? "Keluar " : "Masuk "}</span>
                      {hidden ? null : out ? "−" : "+"}{rp(e.content.amt)}
                    </span>
                  </SwipeRow>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>
      </div>

      {filtering ? <FilterSheet value={filter} cats={cats} today={today} onChange={setFilter} onClose={() => setFiltering(false)} /> : null}
      {removing ? <RemoveEntry entry={removing} onClose={() => setRemoving(null)} /> : null}
      {editing ? <EditSheet entry={editing} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}

function ActiveFilter({ text, onRemove }: { text: string; onRemove: () => void }) {
  return (
    <Chip label={`Hapus filter ${text}`} onClick={onRemove}>
      <span className={styles.withIcon}>{text}<Icon name="close" className={styles.icon} /></span>
    </Chip>
  );
}
