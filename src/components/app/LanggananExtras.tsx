"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import type { Category } from "@/lib/domain/categories";
import { formatRupiah } from "@/lib/domain/money";
import { monthLabel } from "@/lib/domain/dates";
import { forecast, periodStart, type PaidMap, type Subscription } from "@/lib/domain/subscriptions";
import styles from "./app.module.css";
import { CategoryBadge } from "./Badge";
import chart from "./charts.module.css";

const Projection = dynamic(() => import("./Projection").then((m) => m.Projection), { ssr: false, loading: () => <div className={chart.barsPlace} /> });

type Props = { subs: Subscription[]; skips: Record<string, true>; month: string; today: string; paid: PaidMap; cats: Category[]; onBalance: (n: number | null) => void; onEdit: (s: Subscription | "new") => void };

/** The subscription list and the 12-month forecast; loaded after the first paint to keep the first load small. */
export function LanggananExtras({ subs, skips, month, today, paid, cats, onBalance, onEdit }: Props) {
  const plan = forecast(subs, skips, month, 12);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  const near = useCallback((el: HTMLElement | null) => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    // All entries are needed for the balance, so they are only loaded for someone who gets here.
    const o = new IntersectionObserver((x) => x.some((i) => i.isIntersecting) && setSeen(true), { rootMargin: "20%" });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <>
      <section aria-labelledby="list-h" className={styles.col}>
        <h2 id="list-h" className={styles.heading}>Daftar langganan</h2>
        <ul className={styles.card}>
          {subs.map((s) => (
            <li key={s.id} className={styles.cardRow}>
              <span className={styles.withBadge}>
              <CategoryBadge cats={cats} id={s.cat} />
              <span className={styles.entryText}>
                <span>{s.name}</span> <span className={styles.entryNote}>Rp {formatRupiah(s.amt)} {s.cycle === "yearly" ? "per tahun" : "per bulan"}{s.until && s.until < today ? " · berakhir" : ""}</span>
              </span>
              </span>
              <Button variant="ghost" className={styles.tight} onClick={() => onEdit(s)} aria-label={`Ubah ${s.name}`}>Ubah</Button>
            </li>
          ))}
        </ul>
        <Button onClick={() => onEdit("new")}>Tambah langganan</Button>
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
                <span>Rp {formatRupiah(p.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

    </>
  );
}
