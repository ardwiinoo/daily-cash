"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { loadEverything } from "@/lib/client/summary-data";
import { dateBrief, shiftDate } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import { along, balanceHistory, perYear, type Point, project, projectionEnd, stepPath } from "@/lib/domain/projection";
import type { PaidMap, Subscription } from "@/lib/domain/subscriptions";
import { balance } from "@/lib/domain/summary";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import chart from "./charts.module.css";
import { typed, useMoney } from "./money";
import { Plot } from "./Plot";

const SPANS = [
  { value: "6", label: "6 bulan" },
  { value: "12", label: "12 bulan" },
] as const;
const PAST_MONTHS = 3;

const line = (points: Point[], from: string, to: string, low: number, high: number, cls: string) => <path d={stepPath(points, from, to, low, high)} className={`${chart.balance} ${cls}`} />;

type Props = { subs: Subscription[]; skips: Record<string, true>; paid: PaidMap; today: string; onBalance: (n: number | null) => void };

/** The real balance up to today, and what is left of it when only the subscriptions happen. Never part of a real figure. */
export function Projection({ subs, skips, paid, today, onBalance }: Props) {
  const app = useApp();
  const { ctx, store } = app;
  const { hidden, signed, signedText } = useMoney();
  const [entries, setEntries] = useState<EntryView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [span, setSpan] = useState<"6" | "12">("6");

  const load = useCallback(async () => {
    if (!ctx) return;
    const r = await loadEverything(ctx, await store.all(), setProgress).catch(() => ({ ok: false }) as const);
    setFailed(!r.ok);
    setEntries(r.ok ? r.entries : null);
    onBalance(r.ok ? balance(r.entries.filter((e) => e.occurredOn <= today)) : null);
  }, [ctx, store, today, onBalance]);

  useEffect(() => {
    // Loads when the section first comes near, and again when the data changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, app.rev, app.pending]);

  if (!entries)
    return (
      <div className={styles.col}>
        {failed ? (
          <>
            <p className={styles.muted}>Perkiraan saldo butuh semua catatanmu, dan sekarang belum bisa dimuat.</p>
            <div className={styles.row}><Button variant="secondary" onClick={() => { setFailed(false); void load(); }}>Coba lagi</Button></div>
          </>
        ) : (
          <p className={styles.muted} role="status">Menghitung saldo… {progress > 0 ? `${progress} catatan sudah dibuka.` : ""}</p>
        )}
      </div>
    );

  const from = shiftDate(today, -PAST_MONTHS);
  const to = projectionEnd(today, Number(span));
  const past = balanceHistory(entries, from, today);
  const now = past.at(-1)!.value;
  const next = project(now, subs, skips, paid, today, Number(span));
  const values = [...past, ...next].map((p) => p.value);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const zero = (100 * high) / Math.max(1, high - low);
  const stops = [...past.map((p) => ({ ...p, text: `${dateBrief(p.date)}: ${signedText(p.value)}` })), ...next.slice(next[0].value === now ? 1 : 0).map((p) => ({ ...p, text: `${dateBrief(p.date)}: perkiraan ${signedText(p.value)}` }))];
  const last = next.at(-1)!.value;

  return (
    <div className={styles.col}>
      <ChoiceChips label="Lama perkiraan" hideLabel value={span} onChange={setSpan} options={SPANS} />
      <p className={styles.flush}>Kalau hanya langganan yang berjalan, <strong className={styles.nowrap}>{signed(now)}</strong> hari ini jadi sekitar <strong className={styles.nowrap}>{signed(last)}</strong> pada {dateBrief(to)}.</p>
      <Plot
        label="Perkiraan saldo"
        spots={stops.map((s) => along(s.date, from, to))}
        texts={stops.map((s) => s.text)}
        max={high}
        month={span}
        signature={`${span}:${values.join()}`}
        legend={
          <p className={chart.key} aria-hidden="true">
            <span><svg className={chart.keySwatch}><line x1="0" y1="50%" x2="100%" y2="50%" className={chart.balance} /></svg>Saldo</span>
            <span><svg className={chart.keySwatch}><line x1="0" y1="50%" x2="100%" y2="50%" className={`${chart.balance} ${chart.guess}`} /></svg>Perkiraan</span>
          </p>
        }
        bars={
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={chart.lines}>
            {low < 0 && !hidden ? <path d={`M0 ${zero}H100`} className={`${chart.balance} ${chart.zero}`} /> : null}
            {line(past, from, to, low, high, "")}
            {line(next[0].value === now ? next : [{ date: today, value: now }, ...next], from, to, low, high, chart.guess)}
          </svg>
        }
        axis={<div className={chart.ends} aria-hidden="true"><span>{dateBrief(from)}</span><span>{dateBrief(to)}</span></div>}
      />
      <p className={styles.muted}>Perkiraan ini hanya menghitung langganan, tanpa pemasukan dan belanja lain. Saldomu yang asli tidak berubah.</p>
    </div>
  );
}

type PreviewProps = { sub: Subscription; others: Subscription[]; skips: Record<string, true>; paid: PaidMap; today: string; balance: number | null };

/** What one subscription costs in a year, and the balance after 12 months without and with it. Nothing is saved or sent. */
export function ProjectionPreview({ sub, others, skips, paid, today, balance: now }: PreviewProps) {
  const { signed } = useMoney();
  const to = projectionEnd(today, 12);
  const start = now ?? 0;
  const without = project(start, others, skips, paid, today, 12);
  const withIt = project(start, [...others, sub], skips, paid, today, 12);
  const values = [...without, ...withIt].map((p) => p.value);
  const [high, low] = [Math.max(0, ...values), Math.min(0, ...values)];
  return (
    <div className={`${chart.card} ${styles.flush}`} aria-live="polite">
      <p className={styles.flush}>Setahun jadi <strong className={styles.nowrap}>{typed(perYear(sub))}</strong>.</p>
      {now === null ? null : (
        <>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={chart.previewLines} aria-hidden="true" focusable="false">
            {line(without, today, to, low, high, chart.quiet)}
            {line(withIt, today, to, low, high, chart.guess)}
          </svg>
          <p className={styles.muted}>Perkiraan saldo 12 bulan lagi: <span className={styles.nowrap}>{signed(without.at(-1)!.value)}</span> tanpa langganan ini (garis penuh), <span className={styles.nowrap}>{signed(withIt.at(-1)!.value)}</span> dengan langganan ini (garis putus).</p>
        </>
      )}
    </div>
  );
}
