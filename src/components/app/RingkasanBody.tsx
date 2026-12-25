"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { nowDate } from "@/lib/client/clock";
import { loadEverything, loadRange, paidFrom, sixMonthRange } from "@/lib/client/summary-data";
import { figures } from "@/lib/domain/budget";
import { categoryName } from "@/lib/domain/categories";
import { dayLabel, monthLabel, todayLocal } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";
import { balance, biggest, categoryShares, dailySeries, monthlySeries, monthTotals, shiftMonth, unreadableCount } from "@/lib/domain/summary";
import { useApp } from "./AppProvider";
import { DailyBars, Donut, MonthBars } from "./Charts";
import { ArtChart, Empty } from "./Empty";
import { SummaryShapes } from "./SkeletonParts";
import styles from "./app.module.css";
import chart from "./charts.module.css";
import { useFirst } from "./useFirst";

const TargetSheet = dynamic(() => import("./TargetSheet").then((m) => m.TargetSheet), { ssr: false });
const rp = (n: number) => `Rp ${formatRupiah(Math.abs(n))}`;

export function RingkasanBody() {
  const app = useApp();
  const today = todayLocal(nowDate());
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [range, setRange] = useState<EntryView[]>([]);
  const [everything, setEverything] = useState<EntryView[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  /** Figures of at least one load are here; before that there is nothing true to show. */
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sheet, setSheet] = useState(false);
  const lastRange = useRef(0);
  const lastAll = useRef(0);

  const loadMonthData = useCallback(async () => {
    if (!app.ctx) return;
    const mine = ++lastRange.current;
    const { from, to } = sixMonthRange(month);
    const r = await loadRange(app.ctx, await app.store.all(), from, to);
    if (mine !== lastRange.current) return;
    const lost = r.ok && r.offline && navigator.onLine; // the request got no answer although there is a connection
    setFailed(!r.ok || lost);
    if (r.ok) setOffline(r.offline && !lost);
    if (r.ok && !lost) {
      setRange(r.entries);
      setLoaded(true);
    }
    setLoading(false);
  }, [app.ctx, app.store, month]);

  const loadBalance = useCallback(async () => {
    if (!app.ctx) return;
    const mine = ++lastAll.current;
    setProgress(0);
    const r = await loadEverything(app.ctx, await app.store.all(), (n) => mine === lastAll.current && setProgress(n));
    if (mine === lastAll.current && r.ok) setEverything(r.entries);
  }, [app.ctx, app.store]);

  useEffect(() => {
    // Loads on mount and whenever the month or the data (rev, pending) changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMonthData();
  }, [loadMonthData, app.rev, app.pending]);

  useEffect(() => {
    // The all-time balance loads after the month figures and again when the data changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadBalance();
  }, [loadBalance, app.rev, app.pending]);

  const cats = app.vault?.categories ?? [];
  const data = everything ?? range;
  const totals = monthTotals(data, month);
  const shares = categoryShares(data, cats, month);
  const days = dailySeries(data, month);
  const months = monthlySeries(data, month, 6);
  const top = biggest(data, cats, month);
  const unreadable = unreadableCount(data);
  const target = app.vault?.target ?? 0;
  const catTargets = Object.entries(app.vault?.catTargets ?? {});
  const fig = figures({ entries: data, subs: app.vault?.subs ?? [], skips: app.vault?.skips ?? {}, paid: paidFrom(data), target, month, today });
  const isCurrent = month === current;
  const usedByCat = (id: string) => data.reduce((n, e) => (e.content?.type === "out" && e.content.cat === id && e.occurredOn.startsWith(month) ? n + e.content.amt : n), 0);
  const first = useFirst(loaded);
  const retry = () => {
    if (!loaded) setLoading(true);
    void loadMonthData();
    if (!everything) void loadBalance();
  };
  const empty = data.every((e) => !e.occurredOn.startsWith(month));

  return (
    <main className={`${styles.page} ${styles.enter}`}>
      <h1 className={styles.title}>Ringkasan</h1>

      <div className={styles.dayhead}>
        <Button variant="ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Bulan sebelumnya">‹</Button>
        <h2 className={styles.heading}>{monthLabel(`${month}-01`)}</h2>
        <Button variant="ghost" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent} aria-label="Bulan berikutnya">›</Button>
      </div>

      {offline ? <p className={styles.notice}>Kamu sedang offline. Angka di bawah mungkin belum lengkap.</p> : null}
      {failed && !loading ? (
        <div className={styles.col}>
          <p role="alert" className={styles.error}>Belum bisa memuat ringkasan. Coba lagi sebentar lagi ya.</p>
          <div className={styles.row}><Button variant="secondary" onClick={retry}>Coba lagi</Button></div>
        </div>
      ) : null}
      {unreadable > 0 ? <p className={styles.muted}>{unreadable} catatan tidak bisa dibuka dan tidak ikut dihitung.</p> : null}

      <div className={`${styles.region} ${first ? styles.first : ""}`} aria-busy={loading}>
      {loading && !loaded ? <SummaryShapes /> : null}
      {loaded ? (
      <section aria-labelledby="cards-h" className={styles.col}>
        <h2 id="cards-h" className={styles.heading}>Bulan ini dalam angka</h2>
        <div className={chart.cards}>
          <div className={`${chart.stat} ${chart.statIn}`}>
            <span className={chart.statLabel}>Masuk</span>
            <span className={chart.statValue}>{rp(totals.income)}</span>
          </div>
          <div className={`${chart.stat} ${chart.statOut}`}>
            <span className={chart.statLabel}>Keluar</span>
            <span className={chart.statValue}>{rp(totals.expense)}</span>
          </div>
          <div className={`${chart.stat} ${chart.statDiff}`}>
            <span className={chart.statLabel}>Selisih</span>
            <span className={chart.statValue}>{totals.diff < 0 ? "−" : ""}{rp(totals.diff)}{totals.diff < 0 ? " (kurang)" : ""}</span>
          </div>
        </div>
        <p className={styles.muted}>
          {everything ? `Saldo total: ${balance(everything) < 0 ? "−" : ""}${rp(balance(everything))}` : `Menghitung saldo total… ${progress} catatan sudah dibuka.`}
        </p>
      </section>
      ) : null}

      {loaded && (target > 0 || catTargets.length > 0) ? (
        <section aria-labelledby="target-h" className={chart.card}>
          <h2 id="target-h" className={styles.heading}>Target</h2>
          {!isCurrent ? <p className={styles.muted}>Memakai target sekarang.</p> : null}
          {target > 0 ? (
            <>
              <div className={chart.rowSplit}>
                <span>Terpakai {rp(fig.used)} dari {rp(target)}</span>
                <span>{fig.pct}%</span>
              </div>
              <progress className={chart.progress} max={target} value={Math.min(fig.used, target)} aria-label="Terpakai dari target bulanan" />
              {isCurrent && fig.M > 0 ? <p className={styles.muted}>Langganan menunggu {rp(fig.M)} (belum dihitung terpakai, tapi dicadangkan).</p> : null}
              {fig.allowance !== null ? <p>Jatah harian: {rp(fig.allowance)}{fig.allowance === 0 ? ". Pelan-pelan ya, tidak apa-apa." : ""}</p> : null}
              {fig.projection !== null ? <p className={styles.muted}>Proyeksi akhir bulan: {rp(fig.projection)}</p> : null}
            </>
          ) : null}
          {catTargets.length > 0 ? (
            <ul className={styles.list} aria-label="Target per kategori">
              {catTargets.map(([id, t]) => {
                const used = usedByCat(id);
                return (
                  <li key={id} className={styles.col}>
                    <div className={chart.rowSplit}>
                      <span>{categoryName(cats, id)}: {rp(used)} dari {rp(t)}</span>
                      <span>{Math.round((used / t) * 100)}%</span>
                    </div>
                    <progress className={chart.progress} max={t} value={Math.min(used, t)} aria-label={`Terpakai dari target ${categoryName(cats, id)}`} />
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
      {loading && !loaded ? null : (
      <div className={styles.row}>
        <Button variant="secondary" onClick={() => setSheet(true)}>{target > 0 || catTargets.length > 0 ? "Ubah target" : "Atur target"}</Button>
      </div>
      )}

      {!loaded ? null : empty ? (
        offline ? null : (
          <Empty art={<ArtChart />} text="Belum ada catatan di bulan ini. Setelah kamu mencatat, grafiknya muncul di sini.">
            <Link href="/" className={styles.linkButton}>Catat sekarang</Link>
          </Empty>
        )
      ) : (
        <>
          <section aria-labelledby="donut-h" className={styles.col}>
            <h2 id="donut-h" className={styles.heading}>Pengeluaran per kategori</h2>
            {shares.total === 0 ? <p className={styles.muted}>Belum ada pengeluaran di bulan ini.</p> : <Donut slices={shares.slices} total={shares.total} />}
          </section>

          <section aria-labelledby="daily-h" className={styles.col}>
            <h2 id="daily-h" className={styles.heading}>Pengeluaran harian</h2>
            <DailyBars days={days} />
          </section>

          <section aria-labelledby="six-h" className={styles.col}>
            <h2 id="six-h" className={styles.heading}>Enam bulan terakhir</h2>
            <MonthBars months={months} />
          </section>

          {top ? (
            <section aria-labelledby="top-h" className={styles.col}>
              <h2 id="top-h" className={styles.heading}>Paling boros</h2>
              <p>Kategori terbesar: {top.category.name} ({rp(top.category.amount)}).</p>
              <p>Hari terbesar: {dayLabel(top.day.date, today)} ({rp(top.day.amount)}).</p>
            </section>
          ) : null}
        </>
      )}

      </div>
      {sheet ? <TargetSheet onClose={() => setSheet(false)} /> : null}
    </main>
  );
}
