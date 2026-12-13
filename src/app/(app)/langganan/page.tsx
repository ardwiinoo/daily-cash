"use client";

import { lazy, Suspense, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Section from "@/components/ui/Section";
import { useData } from "@/lib/data/store";
import { categoryById } from "@/lib/domain/categories";
import { currentMonth, formatShortDate, todayLocal } from "@/lib/domain/dates";
import { formatRupiah } from "@/lib/domain/money";
import { chargesIn, type Subscription } from "@/lib/domain/subscriptions";
import { daysBetween, nextCharge, perMonth } from "@/lib/domain/subscriptions-view";
import type { SubTarget } from "@/components/langganan/SubSheets";

// Form dan detail hanya dimuat saat dibuka (menjaga JS awal kecil).
const SubSheets = lazy(() => import("@/components/langganan/SubSheets"));

const noYear = (date: string) => formatShortDate(date).replace(/ \d{4}$/, "");

function when(date: string | null, today: string): { label: string; tone: "soon" | "later" } | null {
  if (!date) return null;
  const n = daysBetween(today, date);
  if (n === 0) return { label: "Hari ini", tone: "soon" };
  if (n === 1) return { label: "Besok", tone: "soon" };
  return { label: `${n} hari lagi`, tone: n <= 3 ? "soon" : "later" };
}

export default function LanggananPage() {
  const d = useData();
  const [target, setTarget] = useState<SubTarget | null>(null);
  const today = todayLocal();
  const month = currentMonth();
  // Halaman ini memang untuk melihat nominal tagihan: tidak ikut preferensi "sembunyikan saldo".
  const money = formatRupiah;
  const subs = d.vault.subs;

  const active = useMemo(
    () =>
      subs
        .filter((s) => s.status === "active")
        .map((s) => ({ s, next: nextCharge(s, today) }))
        .sort((a, b) => (a.next ?? "9999").localeCompare(b.next ?? "9999")),
    [subs, today],
  );
  const ended = subs.filter((s) => s.status === "ended");
  const charges = chargesIn(subs, month);
  const paid = charges.filter((c) => c.date <= today).reduce((a, c) => a + c.amt, 0);
  const upcoming = charges.filter((c) => c.date > today).reduce((a, c) => a + c.amt, 0);
  const monthly = active.reduce((a, x) => a + perMonth(x.s), 0);

  const row = (s: Subscription, right: React.ReactNode) => {
    const cat = categoryById(d.categories, s.cat);
    return (
      <button key={s.id} type="button" className="dc-row-btn" onClick={() => setTarget({ kind: "sub", id: s.id })} data-testid="sub-row" data-sub-id={s.id}>
        <span className="dc-dot" data-color={cat?.warna ?? "butter"} aria-hidden="true">
          {cat?.ikon ?? "🧾"}
        </span>
        <span className="dc-row-main">
          <span className="dc-row-title">{s.nama}</span>
          <span className="dc-row-sub">
            {money(s.amt)} / {s.cycle === "yearly" ? "tahun" : "bulan"}
          </span>
        </span>
        {right}
      </button>
    );
  };

  return (
    <>
      <header className="dc-page-header">
        <h1 className="dc-title">Langganan</h1>
        <p className="dc-subtitle">Tagihan berulang yang otomatis dihitung di catatan bulanan Anda.</p>
      </header>

      <Card>
        <div className="dc-sub-hero" data-testid="sub-hero">
          <div>
            <p className="dc-label">Tagihan bulan ini</p>
            <p className="dc-sub-total" data-testid="sub-month-total">
              {money(paid + upcoming)}
            </p>
          </div>
          <div className="dc-sub-split">
            <div>
              <span className="dc-label">Sudah terpotong</span>
              <strong data-testid="sub-paid">{money(paid)}</strong>
            </div>
            <div>
              <span className="dc-label">Akan datang</span>
              <strong data-testid="sub-upcoming">{money(upcoming)}</strong>
            </div>
          </div>
          {active.length > 0 && (
            <p className="dc-subtitle" data-testid="sub-monthly-eq">
              {active.length} langganan aktif · setara {money(monthly)} per bulan
            </p>
          )}
        </div>
      </Card>

      <Button onClick={() => setTarget({ kind: "new" })} data-testid="sub-add">
        + Tambah langganan
      </Button>

      <Section id="sec-sub-aktif" title={`Aktif (${active.length})`}>
        {active.length === 0 ? (
          <Card>
            <p className="dc-muted" data-testid="sub-empty">
              Belum ada langganan. Catat Netflix, Spotify, cicilan, atau tagihan rutin lain, dan tagihannya otomatis masuk ke saldo bulanan.
            </p>
          </Card>
        ) : (
          <div className="dc-rows">
            {active.map(({ s, next }) => {
              const w = when(next, today);
              return row(
                s,
                <span className="dc-sub-when">
                  <span className="dc-sub-date">{next ? noYear(next) : "-"}</span>
                  {w && (
                    <span className="dc-pill" data-tone={w.tone === "soon" ? "soon" : undefined}>
                      {w.label}
                    </span>
                  )}
                </span>,
              );
            })}
          </div>
        )}
      </Section>

      {ended.length > 0 && (
        <Section id="sec-sub-berhenti" title={`Berhenti (${ended.length})`}>
          <div className="dc-rows dc-sub-list-ended">
            {ended.map((s) =>
              row(
                s,
                <span className="dc-sub-when">
                  <span className="dc-pill" data-tone="muted">
                    Berhenti {s.until ? noYear(s.until) : ""}
                  </span>
                </span>,
              ),
            )}
          </div>
        </Section>
      )}

      {target && (
        <Suspense fallback={null}>
          <SubSheets key={target.kind === "sub" ? target.id : "new"} target={target} onClose={() => setTarget(null)} />
        </Suspense>
      )}
    </>
  );
}
