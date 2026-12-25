"use client";

import { Button } from "@/components/Button";
import { formatRupiah } from "@/lib/domain/money";
import { monthLabel } from "@/lib/domain/dates";
import { forecast, periodStart, type Subscription } from "@/lib/domain/subscriptions";
import styles from "./app.module.css";

type Props = { subs: Subscription[]; skips: Record<string, true>; month: string; today: string; onEdit: (s: Subscription | "new") => void };

/** The subscription list and the 12-month forecast; loaded after the first paint to keep the first load small. */
export function LanggananExtras({ subs, skips, month, today, onEdit }: Props) {
  const plan = forecast(subs, skips, month, 12);
  return (
    <>
      <section aria-labelledby="list-h" className={styles.col}>
        <h2 id="list-h" className={styles.heading}>Daftar langganan</h2>
        <ul className={styles.card}>
          {subs.map((s) => (
            <li key={s.id} className={styles.cardRow}>
              <span className={styles.entryText}>
                <span>{s.name}</span> <span className={styles.entryNote}>Rp {formatRupiah(s.amt)} {s.cycle === "yearly" ? "per tahun" : "per bulan"}{s.until && s.until < today ? " · berakhir" : ""}</span>
              </span>
              <Button variant="ghost" className={styles.tight} onClick={() => onEdit(s)} aria-label={`Ubah ${s.name}`}>Ubah</Button>
            </li>
          ))}
        </ul>
        <Button onClick={() => onEdit("new")}>Tambah langganan</Button>
      </section>

      {subs.length > 0 ? (
        <section aria-labelledby="fc-h" className={styles.col}>
          <h2 id="fc-h" className={styles.heading}>Perkiraan 12 bulan</h2>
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
