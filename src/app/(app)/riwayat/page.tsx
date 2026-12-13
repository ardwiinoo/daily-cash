"use client";

import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { EntryRow } from "@/components/app/EntryRow";
import { SwipeRow } from "@/components/app/SwipeRow";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { addMonths, currentMonth, formatMonthLabel } from "@/lib/domain/dates";
import { formatDayLabel } from "@/lib/domain/dates-day";
import { filterEntries, groupByDay, totals, type Entry, type Filter } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";

// Sheet ubah/hapus hanya dimuat saat dibuka (menjaga JS awal kecil).
const LoadError = lazy(() => import("@/components/app/LoadError"));
const EntryEditor = lazy(() => import("@/components/app/EntryEditor"));

export default function RiwayatPage() {
  const d = useData();
  const { toast } = useToast();
  // Bawaan: BULAN BERJALAN (bukan bulan lain; PRD 8.4). Tautan dari Ringkasan boleh menentukan bulan/kategori/jenis.
  const params = useSearchParams();
  const nowMonth = currentMonth();
  const [month, setMonth] = useState(() => {
    const b = params.get("bulan");
    return b && /^d{4}-(0[1-9]|1[0-2])$/.test(b) && b <= nowMonth ? b : nowMonth;
  });
  const [filter, setFilter] = useState<Filter>(() => {
    const t = params.get("tipe");
    return { query: "", cat: params.get("kategori") ?? "all", type: t === "in" || t === "out" ? t : "all" };
  });
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    void d.loadMonth(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const all = d.entriesFor(month);
  const shown = useMemo(() => (all ? filterEntries(all, filter, d.categories) : []), [all, filter, d.categories]);
  const groups = useMemo(() => groupByDay(shown), [shown]);
  const sum = useMemo(() => totals(shown), [shown]);
  const filtering = filter.query.trim() !== "" || filter.cat !== "all" || filter.type !== "all";

  function swipeDelete(e: Entry) {
    void d.removeEntry(e.id).then((gone) => {
      toast({
        message: `Dihapus: ${formatRupiah(e.amt)}`,
        actionLabel: "Urungkan",
        onAction: () => {
          if (gone) void d.saveEntry({ id: gone.id, occurredOn: gone.occurredOn, amt: gone.amt, type: gone.type, cat: gone.cat, note: gone.note, ts: gone.ts });
        },
      });
    });
  }

  return (
    <>
      <header className="dc-page-header">
        <h1 className="dc-title">Riwayat</h1>
        <p className="dc-subtitle">Geser catatan ke kiri untuk menghapus, atau ketuk untuk mengubah.</p>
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

      <Card>
        <div className="dc-stack">
          <label className="dc-field">
            <span className="dc-label">Cari catatan, kategori, atau nominal</span>
            <input
              className="dc-input dc-input-plain"
              type="search"
              value={filter.query}
              onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
              data-testid="search"
              autoComplete="off"
            />
          </label>
          <div className="dc-seg" role="group" aria-label="Filter jenis">
            {(
              [
                ["all", "Semua"],
                ["out", "Pengeluaran"],
                ["in", "Pemasukan"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" data-kind={k === "all" ? undefined : k} aria-pressed={filter.type === k} onClick={() => setFilter((f) => ({ ...f, type: k }))} data-testid={`filter-${k}`}>
                {label}
              </button>
            ))}
          </div>
          <label className="dc-field">
            <span className="dc-label">Kategori</span>
            <select className="dc-input" value={filter.cat} onChange={(e) => setFilter((f) => ({ ...f, cat: e.target.value }))} data-testid="filter-cat">
              <option value="all">Semua kategori</option>
              {d.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.ikon} {c.nama} ({c.tipe === "out" ? "keluar" : "masuk"}
                  {c.arsip ? ", arsip" : ""})
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      {all === null && d.monthFailed(month) ? (
        <Suspense fallback={null}>
          <LoadError onRetry={() => void d.loadMonth(month)} />
        </Suspense>
      ) : all === null ? (
        <div className="dc-stack" aria-busy="true" data-testid="history-loading">
          <Skeleton size="row" />
          <Skeleton size="row" />
          <Skeleton size="row" />
        </div>
      ) : groups.length === 0 ? (
        <Card>
          <p data-testid="history-empty">{filtering ? "Tidak ada catatan yang cocok dengan pencarian." : "Belum ada catatan bulan ini."}</p>
        </Card>
      ) : (
        <>
          <p className="dc-subtitle" data-testid="month-total">
            Masuk {formatRupiah(sum.in)} · Keluar {formatRupiah(sum.out)}
          </p>
          {groups.map((g) => (
            <section key={g.date} aria-label={formatDayLabel(g.date)} data-testid="day-group" data-date={g.date}>
              <div className="dc-day">
                <span>{formatDayLabel(g.date)}</span>
                <span data-testid="day-total">
                  {g.totalIn > 0 ? `+${formatRupiah(g.totalIn)} ` : ""}
                  {g.totalOut > 0 ? `-${formatRupiah(g.totalOut)}` : ""}
                </span>
              </div>
              <div className="dc-rows">
                {g.entries.map((e) => (
                  e.sub ? (
                    <EntryRow key={e.id} entry={e} categories={d.categories} onOpen={setEditing} />
                  ) : (
                    <SwipeRow key={e.id} onSwipeDelete={() => swipeDelete(e)}>
                      <EntryRow entry={e} categories={d.categories} onOpen={setEditing} />
                    </SwipeRow>
                  )
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {editing && (
        <Suspense fallback={null}>
          <EntryEditor entryId={editing} onClose={() => setEditing(null)} />
        </Suspense>
      )}
    </>
  );
}
