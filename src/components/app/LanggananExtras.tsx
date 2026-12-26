"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import type { Category } from "@/lib/domain/categories";
import { dateBrief, monthLabel } from "@/lib/domain/dates";
import { forecast, hasEnded, periodStart, type PaidMap, type Subscription } from "@/lib/domain/subscriptions";
import styles from "./app.module.css";
import { CategoryBadge } from "./Badge";
import chart from "./charts.module.css";
import { spoken, useMoney } from "./money";
import { SwipeRow } from "./SwipeRow";

const Projection = dynamic(() => import("./Projection").then((m) => m.Projection), { ssr: false, loading: () => <div className={chart.barsPlace} /> });

type Props = { subs: Subscription[]; skips: Record<string, true>; month: string; today: string; paid: PaidMap; cats: Category[]; onBalance: (n: number | null) => void; onEdit: (s: Subscription | "new") => void; onRemove: (s: Subscription) => void };

/** The subscription list and the 12-month forecast; loaded after the first paint to keep the first load small. */
export function LanggananExtras({ subs, skips, month, today, paid, cats, onBalance, onEdit, onRemove }: Props) {
  const { rp, text } = useMoney();
  const [swiped, setSwiped] = useState<string | null>(null);
  const active = subs.filter((s) => !hasEnded(s, today));
  const ended = subs.filter((s) => hasEnded(s, today));
  const plan = forecast(subs, skips, month, 12);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  const near = useCallback((el: HTMLElement | null) => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    // All entries are needed for the balance, so they are only loaded for someone who gets here.
    const o = new IntersectionObserver((x) => x.some((i) => i.isIntersecting) && setSeen(true), { rootMargin: "20%" });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const row = (s: Subscription) => {
    const every = s.cycle === "yearly" ? "per tahun" : "per bulan";
    return (
      <li key={s.id}>
        <SwipeRow
          open={swiped === s.id}
          onOpen={(o) => setSwiped((id) => (o ? s.id : id === s.id ? null : id))}
          onTap={() => onEdit(s)}
          onEdit={() => onEdit(s)}
          onDelete={() => onRemove(s)}
          name={`${s.name} ${spoken(text(s.amt))}`}
        >
          <span className={styles.withBadge}>
            <CategoryBadge cats={cats} id={s.cat} />
            <span className={styles.entryText}>
              <span>{s.name}</span> <span className={styles.entryNote}>{rp(s.amt)} {every}{hasEnded(s, today) ? ` · berakhir ${dateBrief(s.until!)}` : ""}</span>
            </span>
          </span>
          <span className={styles.change}>Ubah</span>
        </SwipeRow>
      </li>
    );
  };

  return (
    <>
      <section aria-labelledby="list-h" className={styles.col}>
        <h2 id="list-h" className={styles.heading}>Daftar langganan</h2>
        {active.length > 0 ? <ul className={styles.card}>{active.map(row)}</ul> : <p className={styles.muted}>Tidak ada langganan yang masih berjalan.</p>}
        <Button onClick={() => onEdit("new")}>Tambah langganan</Button>
        {ended.length > 0 ? (
          <details className={chart.numbers}>
            <summary>Sudah berakhir ({ended.length})</summary>
            <ul className={styles.card}>{ended.map(row)}</ul>
          </details>
        ) : null}
      </section>

      {subs.length > 0 ? (
        <section aria-labelledby="pj-h" className={styles.col} ref={near}>
          <h2 id="pj-h" className={styles.heading}>Perkiraan saldo</h2>
          {seen ? <Projection subs={subs} skips={skips} paid={paid} today={today} onBalance={onBalance} /> : <div className={chart.barsPlace} />}
        </section>
      ) : null}

      {subs.length > 0 ? (
        <section aria-labelledby="fc-h" className={styles.col}>
          <h2 id="fc-h" className={styles.heading}>Perkiraan tagihan 12 bulan</h2>
          <ul className={styles.card}>
            {plan.map((p) => (
              <li key={p.period} className={styles.cardRow}>
                <span>{monthLabel(periodStart(p.period))}</span>
                <span>{rp(p.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

    </>
  );
}
