"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import TargetCard from "@/components/app/TargetCard";
import DailyBars from "@/components/charts/DailyBars";
import DonutChart from "@/components/charts/DonutChart";
import PairedBars from "@/components/charts/PairedBars";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";
import { useData } from "@/lib/data/store";
import { addMonths, currentMonth, formatMonthLabel } from "@/lib/domain/dates";
import { formatRupiah } from "@/lib/domain/money";
import { biggestSpend, dailyExpenses, expenseByCategory, monthlyComparison, targetStatus, totalsByType } from "@/lib/domain/summary";
import type { Entry } from "@/lib/domain/history";

function EmptyState({ children }: { children: string }) {
  return (
    <div className="dc-empty" data-testid="empty-state">
      <p>{children}</p>
      <Link href="/">Catat pengeluaran</Link>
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
    for (const m of window6) void d.loadMonth(m);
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
  const daily = useMemo(() => dailyExpenses(list, month, new Date()), [list, month]);
  const pairs = useMemo(() => monthlyComparison(byMonth, month), [byMonth, month]);
  const st = targetStatus(d.vault.target, sum.out, month, now);
  const money = (n: number) => (hidden ? "Rp •••••" : formatRupiah(n));
  const hasPairs = pairs.some((p) => p.in > 0 || p.out > 0);

  return (
    <>
      <header>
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

      {entries === null ? (
        <div className="dc-stack" aria-busy="true" data-testid="summary-loading">
          <Skeleton height="5rem" />
          <Skeleton height="10rem" />
          <Skeleton height="10rem" />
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
              <h2 className="dc-subtitle">Pengeluaran per kategori</h2>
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
              <h2 className="dc-subtitle">Pengeluaran harian</h2>
              {daily.total === 0 ? <EmptyState>Belum ada pengeluaran bulan ini.</EmptyState> : <DailyBars days={daily.days} average={daily.average} allowance={st ? Math.floor(st.target / daily.days.length) : null} total={daily.total} />}
            </div>
          </Card>

          <Card>
            <div className="dc-stack">
              <h2 className="dc-subtitle">Pemasukan vs pengeluaran, 6 bulan</h2>
              {!allLoaded ? <Skeleton height="10rem" /> : hasPairs ? <PairedBars pairs={pairs} /> : <EmptyState>Belum ada catatan dalam 6 bulan ini.</EmptyState>}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
