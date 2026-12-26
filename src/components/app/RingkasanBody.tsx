"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { MonthNav } from "@/components/MonthNav";
import { nowDate } from "@/lib/client/clock";
import { loadEverything, loadRange, paidFrom, sixMonthRange } from "@/lib/client/summary-data";
import { figures } from "@/lib/domain/budget";
import { categoryName } from "@/lib/domain/categories";
import { dayLabel, monthLabel, todayLocal } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import { groupsFor } from "@/lib/domain/subscriptions";
import { balance, biggest, categoryShares, dailySeries, monthlySeries, monthTotals, shiftMonth, unreadableCount } from "@/lib/domain/summary";
import { useApp } from "./AppProvider";
import { CategoryBadge } from "./Badge";
import { DailyBars, Donut, MonthBars } from "./Charts";
import { Count } from "./Count";
import { ArtChart, Empty } from "./Empty";
import { Meter } from "./Meter";
import { MoneyTitle, useMoney } from "./money";
import { SummaryShapes } from "./SkeletonParts";
import styles from "./app.module.css";
import chart from "./charts.module.css";
import { useFirst } from "./useFirst";

const TargetSheet = dynamic(() => import("./TargetSheet").then((m) => m.TargetSheet), { ssr: false });

export function RingkasanBody() {
  const app = useApp();
  const { hidden, rp, signed } = useMoney();
  const today = todayLocal(nowDate());
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [range, setRange] = useState<EntryView[]>([]);
  const [everything, setEverything] = useState<EntryView[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The dates `range` covers. Months outside are unknown, which is not the same as empty. */
  const [covered, setCovered] = useState<{ from: string; to: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [sheet, setSheet] = useState(false);
  const lastRange = useRef(0);
  const known = useRef<{ from: string; to: string } | null>(null);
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
    if (!r.ok || lost) return;
    const has = known.current;
    // Offline the answer holds only what waits to be sent; figures that are already here are better than that.
    if (r.offline && has && has.from <= from && has.to >= to) return;
    known.current = { from, to };
    setRange(r.entries);
    setCovered({ from, to });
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
  const need = sixMonthRange(month);
  const loaded = everything !== null || (covered !== null && covered.from <= need.from && covered.to >= need.to);
  const loading = !loaded && !failed;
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
  const bills = groupsFor(app.vault?.subs ?? [], paidFrom(data), app.vault?.skips ?? {}, current, today);
  const unpaid = { count: bills.overdue.count + bills.pending.count, total: bills.overdue.total + bills.pending.total };
  const usedByCat = (id: string) => data.reduce((n, e) => (e.content?.type === "out" && e.content.cat === id && e.occurredOn.startsWith(month) ? n + e.content.amt : n), 0);
  const first = useFirst(loaded);
  const retry = () => {
    setFailed(false);
    void loadMonthData();
    if (!everything) void loadBalance();
  };
  const step = (by: number) => {
    setFailed(false);
    setMonth((m) => (shiftMonth(m, by) > current ? m : shiftMonth(m, by))); // quick taps add up
  };
  const empty = data.every((e) => !e.occurredOn.startsWith(month));

  const column = `${styles.region} ${first ? styles.first : ""}`;

  return (
    <main className={`${styles.page} ${styles.wide} ${styles.enter}`}>
      <MoneyTitle>Ringkasan</MoneyTitle>

      <MonthNav onPrevious={() => step(-1)} onNext={() => step(1)} nextDisabled={isCurrent}>
        <h2 className={styles.heading}>{monthLabel(`${month}-01`)}</h2>
      </MonthNav>

      {offline ? <p className={styles.notice}>Kamu sedang offline. Angka di bawah mungkin belum lengkap.</p> : null}
      {failed ? (
        <div className={styles.col}>
          <p role="alert" className={styles.error}>Belum bisa memuat ringkasan. Coba lagi sebentar lagi ya.</p>
          <div className={styles.row}><Button variant="secondary" onClick={retry}>Coba lagi</Button></div>
        </div>
      ) : null}
      {loaded && unreadable > 0 ? <p className={styles.muted}>{unreadable} catatan tidak bisa dibuka dan tidak ikut dihitung.</p> : null}

      {loading ? <div aria-busy="true"><SummaryShapes /></div> : null}
      <div className={styles.columns}>
      <div className={column}>
      {loaded ? (
      <section aria-labelledby="cards-h" className={styles.col}>
        <h2 id="cards-h" className={styles.heading}>Bulan ini dalam angka</h2>
        <div className={chart.cards}>
          <div className={`${chart.stat} ${chart.statIn}`}>
            <span className={chart.statLabel}>Masuk</span>
            <span className={chart.statValue}><Count value={totals.income} /></span>
          </div>
          <div className={`${chart.stat} ${chart.statOut}`}>
            <span className={chart.statLabel}>Keluar</span>
            <span className={chart.statValue}><Count value={totals.expense} /></span>
          </div>
          <div className={`${chart.stat} ${chart.statDiff} ${chart.statWide}`}>
            <span className={chart.statLabel}>Selisih</span>
            <span className={chart.statValue}><Count value={totals.diff} signed />{totals.diff < 0 && !hidden ? " (kurang)" : ""}</span>
          </div>
        </div>
        <p className={styles.muted}>
          {everything ? <>Saldo total: {signed(balance(everything))}</> : `Menghitung saldo total… ${progress} catatan sudah dibuka.`}
        </p>
      </section>
      ) : null}

      {/* Offline some payments may be missing, and then a paid bill would be called unpaid. */}
      {loaded && isCurrent && !offline && unpaid.count > 0 ? (
        <section aria-labelledby="bills-h" className={chart.card}>
          <h2 id="bills-h" className={styles.heading}>{unpaid.count} tagihan belum dibayar</h2>
          <p className={styles.flush}><strong className={styles.nowrap}>{rp(unpaid.total)}</strong>, belum memotong saldo.</p>
          <div className={styles.row}><Link href="/langganan" className={styles.linkButton}>Lihat tagihan</Link></div>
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
              <Meter value={fig.used} max={target} label="Terpakai dari target bulanan" />
              {isCurrent && fig.M > 0 ? <p className={styles.muted}>Langganan menunggu {rp(fig.M)} (belum dihitung terpakai, tapi dicadangkan).</p> : null}
              {fig.allowance !== null ? <p className={styles.flush}>Jatah harian: <Count value={fig.allowance} />{fig.allowance === 0 && !hidden ? ". Pelan-pelan ya, tidak apa-apa." : ""}</p> : null}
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
                      <span className={styles.withBadge}><CategoryBadge cats={cats} id={id} small />{categoryName(cats, id)}: {rp(used)} dari {rp(t)}</span>
                      <span>{Math.round((used / t) * 100)}%</span>
                    </div>
                    <Meter value={used} max={t} label={`Terpakai dari target ${categoryName(cats, id)}`} />
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
      {loaded ? (
        <div className={styles.row}>
          <Button variant="secondary" onClick={() => setSheet(true)}>{target > 0 || catTargets.length > 0 ? "Ubah target" : "Atur target"}</Button>
        </div>
      ) : null}

      {!loaded ? null : empty ? (
        offline ? null : (
          <Empty art={<ArtChart />} text="Belum ada catatan di bulan ini. Setelah kamu mencatat, grafiknya muncul di sini.">
            <Link href="/" className={styles.linkButton}>Catat sekarang</Link>
          </Empty>
        )
      ) : (
        <section aria-labelledby="donut-h" className={styles.col}>
          <h2 id="donut-h" className={styles.heading}>Pengeluaran per kategori</h2>
          {shares.total === 0 ? <p className={styles.muted}>Belum ada pengeluaran di bulan ini.</p> : <Donut slices={shares.slices} total={shares.total} cats={cats} month={month} />}
        </section>
      )}
      </div>

      {loaded && !empty ? (
        <div className={column}>
          {shares.total > 0 ? (
            <section aria-labelledby="daily-h" className={styles.col}>
              <h2 id="daily-h" className={styles.heading}>Pengeluaran harian</h2>
              <DailyBars days={days} month={month} />
            </section>
          ) : null}

          <section aria-labelledby="six-h" className={styles.col}>
            <h2 id="six-h" className={styles.heading}>Enam bulan terakhir</h2>
            <MonthBars months={months} month={month} />
          </section>

          {top ? (
            <section aria-labelledby="top-h" className={styles.col}>
              <h2 id="top-h" className={styles.heading}>Paling boros</h2>
              <ul className={styles.card}>
                <li className={styles.cardRow}><span className={styles.entryText}><span className={styles.entryNote}>Kategori terbesar</span><span>{top.category.name}</span></span><strong className={styles.nowrap}>{rp(top.category.amount)}</strong></li>
                <li className={styles.cardRow}><span className={styles.entryText}><span className={styles.entryNote}>Hari terbesar</span><span>{dayLabel(top.day.date, today)}</span></span><strong className={styles.nowrap}>{rp(top.day.amount)}</strong></li>
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
      </div>
      {sheet ? <TargetSheet onClose={() => setSheet(false)} /> : null}
    </main>
  );
}
