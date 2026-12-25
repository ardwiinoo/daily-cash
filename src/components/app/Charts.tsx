import { barRects, donutArcs, groupedRects } from "@/lib/domain/chart";
import { formatRupiah } from "@/lib/domain/money";
import type { DayBar, MonthBar, Slice } from "@/lib/domain/summary";
import styles from "./charts.module.css";

const TONES = ["s0", "s1", "s2", "s3", "s4", "s5"] as const;
const SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Donut of expenses by category. The legend carries the same numbers, so color is never the only signal. */
export function Donut({ slices, total }: { slices: Slice[]; total: number }) {
  const arcs = donutArcs(slices.map((s) => s.amount), 50, 50, 46, 33);
  return (
    <div className={styles.donutWrap}>
      <div className={styles.donutBox}>
        <svg viewBox="0 0 100 100" className={styles.donut} role="img" aria-label="Pengeluaran per kategori, rinciannya ada di daftar di bawahnya">
          {arcs.map((a, i) => (a.path ? <path key={slices[i].name} d={a.path} className={`${styles.slice} ${styles[TONES[i % TONES.length]]}`} /> : null))}
        </svg>
        <p className={styles.donutTotal}>
          <span className={styles.statLabel}>Total keluar</span>
          <strong className={total >= 1_000_000_000 ? styles.totalTiny : total >= 100_000_000 ? styles.totalSmall : undefined}>Rp {formatRupiah(total)}</strong>
        </p>
      </div>
      <ul className={styles.legend} aria-label="Rincian pengeluaran per kategori">
        {slices.map((s, i) => (
          <li key={s.name} className={styles.legendItem}>
            <span className={`${styles.swatch} ${styles[TONES[i % TONES.length]]}`} aria-hidden="true" />
            <span className={styles.legendText}>{s.name}</span>
            <span className={styles.legendAmount}>Rp {formatRupiah(s.amount)}</span>
            <span className={styles.legendPct}>{s.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One bar per day. The numbers are available as a list under the chart. */
export function DailyBars({ days }: { days: DayBar[] }) {
  const w = days.length * 10;
  const rects = barRects(days.map((d) => d.expense), w, 40, 0.2);
  const spent = days.filter((d) => d.expense > 0);
  return (
    <div>
      <svg viewBox={`0 0 ${w} 40`} className={styles.bars} role="img" aria-label="Pengeluaran per hari, angkanya ada di daftar di bawahnya" preserveAspectRatio="none">
        {rects.map((r, i) => (r.h > 0 ? <rect key={days[i].date} x={r.x} y={r.y} width={r.w} height={r.h} className={`${styles.bar} ${styles.barOut}`} /> : null))}
      </svg>
      <div className={styles.axis} aria-hidden="true">
        <span>1</span>
        <span>{days.length}</span>
      </div>
      <details>
        <summary>Lihat angka per hari</summary>
        {spent.length === 0 ? (
          <p>Belum ada pengeluaran.</p>
        ) : (
          <ul aria-label="Pengeluaran per hari">
            {spent.map((d) => (
              <li key={d.date}>Tanggal {d.day}: Rp {formatRupiah(d.expense)}</li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}

/** Income and expenses for each of the last months, with a table as the text alternative. */
export function MonthBars({ months }: { months: MonthBar[] }) {
  const rects = groupedRects(months.map((m) => [m.income, m.expense] as [number, number]), months.length * 20, 40);
  return (
    <div>
      <svg viewBox={`0 0 ${months.length * 20} 40`} className={styles.bars} role="img" aria-label="Pemasukan dan pengeluaran enam bulan, angkanya ada di tabel di bawahnya" preserveAspectRatio="none">
        {rects.map(([a, b], i) => (
          <g key={months[i].month}>
            {a.h > 0 ? <rect x={a.x} y={a.y} width={a.w} height={a.h} className={`${styles.bar} ${styles.barIn}`} /> : null}
            {b.h > 0 ? <rect x={b.x} y={b.y} width={b.w} height={b.h} className={`${styles.bar} ${styles.barOut}`} /> : null}
          </g>
        ))}
      </svg>
      <table className={styles.table}>
        
        <thead>
          <tr>
            <th scope="col">Bulan</th>
            <th scope="col">Masuk</th>
            <th scope="col">Keluar</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <th scope="row">{SHORT[Number(m.month.slice(5)) - 1]} {m.month.slice(0, 4)}</th>
              <td>Rp {formatRupiah(m.income)}</td>
              <td>Rp {formatRupiah(m.expense)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
