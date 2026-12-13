"use client";

import Link from "next/link";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import TargetCard from "@/components/app/TargetCard";
import DonutChart from "@/components/charts/DonutChart";
import LazyOnView from "@/components/charts/LazyOnView";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";
import { useData } from "@/lib/data/store";
import { addMonths, currentMonth, formatMonthLabel } from "@/lib/domain/dates";
import { formatRupiah } from "@/lib/domain/money";
import { biggestSpend, expenseByCategory, totalsByType } from "@/lib/domain/summary";
import type { Entry } from "@/lib/domain/history";

// Chart di bawah layar dimuat saat mendekati area tampil (menjaga JS awal kecil).
const LoadError = lazy(() => import("@/components/app/LoadError"));
const DailyPanel = lazy(() => import("@/components/charts/DailyPanel"));
const PairedPanel = lazy(() => import("@/components/charts/PairedPanel"));

function EmptyState({ children }: { children: string }) {
  return (
    <div className="dc-empty" data-testid="empty-state">
      <p>{children}</p>
      <Link href="/" className="dc-link">Catat pengeluaran</Link>
    </div>
  );
}

export default function RingkasanPage() {
  const d = useData();
  const [month, setMonth] = useState(() => currentMonth());
  const nowMonth = currentMonth();
  const now = new Date();
  const hidden = d.vault.prefs.hideBalance;

  // 6 bulan terakhir (untuk perbandingan) dimuat sekaligus
  const window6 = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)), [month]);
  useEffect(() => {
    void d.loadMonths(window6); // satu permintaan untuk 6 bulan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [window6]);

  const entries = d.entriesFor(month);
  const byMonth = useMemo(() => {
    const r: Record<string, Entry[]> = {};
    for (const m of window6) r[m] = d.entriesFor(m) ?? [];
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [window6, d.entriesFor]);
  const allLoaded = window6.every((m) => d.entriesFor(m) !== null);

  const list = useMemo(() => entries ?? [], [entries]);
  const sum = totalsByType(list);
  const donut = useMemo(() => expenseByCategory(list, d.categories), [list, d.categories]);
  const boros = useMemo(() => biggestSpend(list, d.categories), [list, d.categories]);
  const money = (n: number) => (hidden ? "Rp •••••" : formatRupiah(n));
  const subPaid = list.filter((e) => e.sub).reduce((a, e) => a + e.amt, 0);

  return (
    <>
      <header className="dc-page-header">
        <h1 className="dc-title">Ringkasan</h1>
        <p className="dc-subtitle">Hitungan dibuat di perangkat Anda dari catatan yang sudah dibuka.</p>
      </header>

      <div className="dc-month-nav">
        <Button variant="ghost" aria-label="Bulan sebelumnya" onClick={() => setMonth((m) => addMonths(m, -1))} data-testid="month-prev">
          ‹
        </Button>
        <h2 data-testid="month-label" data-month={month}>
          {formatMonthLabel(month)}
        </h2>
        <Button variant="ghost" aria-label="Bulan berikutnya" disabled={month >= nowMonth} onClick={() => setMonth((m) => addMonths(m, 1))} data-testid="month-next">
          ›
        </Button>
      </div>

      {entries === null && d.monthFailed(month) ? (
        <Suspense fallback={null}>
          <LoadError onRetry={() => void d.loadMonth(month)} />
        </Suspense>
      ) : entries === null ? (
        <div className="dc-stack" aria-busy="true" data-testid="summary-loading">
          <Skeleton size="card" />
          <Skeleton size="block" />
          <Skeleton size="block" />
        </div>
      ) : (
        <>
          <Card>
            <div className="dc-stack">
              <div className="dc-stats">
                <div className="dc-stat">
                  <span className="dc-label">Pemasukan</span>
                  <span className="dc-stat-num dc-money-in" data-testid="sum-in">
                    {money(sum.in)}
                  </span>
                </div>
                <div className="dc-stat">
                  <span className="dc-label">Pengeluaran</span>
                  <span className="dc-stat-num dc-money-out" data-testid="sum-out">
                    {money(sum.out)}
                  </span>
                </div>
                <div className="dc-stat">
                  <span className="dc-label">Saldo</span>
                  <span className="dc-stat-num" data-testid="sum-saldo">
                    {money(sum.saldo)}
                  </span>
                </div>
              </div>
              {subPaid > 0 && (
                <p className="dc-subtitle" data-testid="sum-subs">
                  Termasuk langganan {money(subPaid)}
                </p>
              )}
              <Button
                variant="secondary"
                aria-pressed={!hidden}
                onClick={() => void d.updateVault((v) => ({ ...v, prefs: { ...v.prefs, hideBalance: !v.prefs.hideBalance } }))}
                data-testid="toggle-balance"
              >
                {hidden ? "Tampilkan angka" : "Sembunyikan angka"}
              </Button>
            </div>
          </Card>

          <TargetCard target={d.vault.target} catTargets={d.vault.catTargets} categories={d.categories} entries={list} month={month} now={now} />

          <Card>
            <div className="dc-stack">
              <h2 className="dc-section-title">Pengeluaran per kategori</h2>
              {donut.total === 0 ? (
                <EmptyState>Belum ada pengeluaran bulan ini.</EmptyState>
              ) : (
                <>
                  {boros && (
                    <p data-testid="paling-boros">
                      Paling boros bulan ini: <strong>{boros.nama}</strong> — {formatRupiah(boros.amt)} ({boros.pct}% dari pengeluaran)
                    </p>
                  )}
                  <DonutChart slices={donut.slices} total={donut.total} month={month} />
                </>
              )}
            </div>
          </Card>

          <Card>
            <div className="dc-stack">
              <h2 className="dc-section-title">Pengeluaran harian</h2>
              {sum.out === 0 ? <EmptyState>Belum ada pengeluaran bulan ini.</EmptyState> : (
                <LazyOnView slot="daily" size="daily">
                  <DailyPanel entries={list} month={month} target={d.vault.target} />
                </LazyOnView>
              )}
            </div>
          </Card>

          <Card>
            <div className="dc-stack">
              <h2 className="dc-section-title">Pemasukan vs pengeluaran, 6 bulan</h2>
              {!allLoaded ? <Skeleton size="block" /> : (
                <LazyOnView slot="paired" size="paired">
                  <PairedPanel byMonth={byMonth} month={month} />
                </LazyOnView>
              )}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
