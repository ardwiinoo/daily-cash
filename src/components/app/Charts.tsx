"use client";

import { useId, useState, type CSSProperties } from "react";
import palette from "@/components/palette.module.css";
import type { Category } from "@/lib/domain/categories";
import { barShare, dayTicks, donutArcs } from "@/lib/domain/chart";
import { MONTHS, MONTHS_LONG } from "@/lib/domain/dates";
import { sliceTones } from "@/lib/domain/look";
import type { DayBar, MonthBar, Slice } from "@/lib/domain/summary";
import { Badge } from "./Badge";
import styles from "./charts.module.css";
import { Count } from "./Count";
import { useMoney } from "./money";
import { Plot } from "./Plot";
import { useDraw } from "./useDraw";

const vars = (v: Record<string, string | number>) => v as CSSProperties;
/** useId() may contain characters that are not valid inside url(#...). */
const useSvgId = () => `c${useId().replace(/\W/g, "")}`;
const keyOf = (s: Slice) => s.id ?? s.name;
const sizeFor = (n: number) => (n >= 1_000_000_000 ? styles.totalTiny : n >= 100_000_000 ? styles.totalSmall : undefined);

/** Expenses by category: a ring with the total, or the chosen category, inside, and a list that carries the same numbers. */
export function Donut({ slices, total, cats, month }: { slices: Slice[]; total: number; cats: Category[]; month: string }) {
  const { hidden, rp } = useMoney();
  /** Long amounts are written smaller; hidden ones all alike. */
  const size = (n: number) => (hidden ? undefined : sizeFor(n));
  const id = useSvgId();
  const signature = `${month}:${slices.map((s) => `${keyOf(s)}=${s.amount}`).join()}`;
  const { ref, phase } = useDraw(signature);
  const [chosen, setChosen] = useState<{ month: string; key: string } | null>(null);
  const picked = chosen?.month === month ? slices.find((s) => keyOf(s) === chosen.key) : undefined;
  const arcs = donutArcs(slices.map((s) => s.amount), 50, 50, 46, 33);
  const tones = sliceTones(slices, cats);
  const toggle = (s: Slice) => setChosen(picked === s ? null : { month, key: keyOf(s) });
  return (
    <div
      className={styles.donutWrap}
      onKeyDown={(e) => {
        if (e.key === "Escape") setChosen(null);
      }}
    >
      <div className={styles.donutBox} ref={ref} data-phase={phase}>
        <svg viewBox="0 0 100 100" className={styles.donut} role="img" aria-label="Pengeluaran per kategori, rinciannya ada di daftar di bawahnya">
          <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <circle key={signature} cx="50" cy="50" r="39.5" pathLength="100" className={styles.sweep} transform="rotate(-90 50 50)" />
          </mask>
          <g mask={phase === "still" ? undefined : `url(#${id})`}>
            {arcs.map((a, i) => {
              const s = slices[i];
              if (!a.path) return null;
              return <path key={keyOf(s)} d={a.path} data-slice={s.name} data-tone={tones[i]} data-off={picked ? picked !== s : undefined} data-on={picked === s || undefined} className={`${styles.slice} ${palette[tones[i]]}`} onClick={() => toggle(s)} />;
            })}
          </g>
        </svg>
        <p className={styles.donutTotal} aria-live="polite">
          {picked ? (
            <>
              <span className={styles.pickedName}>{picked.name}</span>
              <strong className={size(picked.amount)}>{rp(picked.amount)}</strong>
              <span className={styles.statLabel}>{picked.pct}%</span>
            </>
          ) : (
            <>
              <span className={styles.statLabel}>Total keluar</span>
              <strong className={size(total)}><Count value={total} waiting={phase === "hidden"} /></strong>
            </>
          )}
        </p>
      </div>
      <ul className={styles.legend} aria-label="Rincian pengeluaran per kategori">
        {slices.map((s, i) => (
          <li key={keyOf(s)}>
            <button type="button" className={styles.legendItem} aria-pressed={picked === s} onClick={() => toggle(s)}>
              <Badge look={cats.find((c) => c.id === s.id) ?? null} tone={tones[i]} small />
              <span className={styles.legendText}>{s.name}</span>
              <span className={styles.legendAmount}>{rp(s.amount)}</span>
              <span className={styles.legendPct}>{s.pct}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A bar as high as the plot, moved down by what it does not need, so nothing is ever stretched. */
function Bar({ share, x, width, order, className, fill }: { share: number; x: number; width: number; order: number; className: string; fill?: string }) {
  return (
    <rect
      x={`${x}%`}
      y="0"
      width={`${width}%`}
      height="100%"
      data-none={share === 0 || undefined}
      className={`${styles.bar} ${className}`}
      style={vars({ "--down": `${(1 - share) * 100}%`, "--order": order, ...(fill ? { fill } : {}) })}
    />
  );
}

/** Expenses per day of one month. */
export function DailyBars({ days, month }: { days: DayBar[]; month: string }) {
  const { rp, text } = useMoney();
  const max = Math.max(...days.map((d) => d.expense));
  const name = MONTHS_LONG[Number(month.slice(5)) - 1];
  const spent = days.filter((d) => d.expense > 0);
  const n = days.length;
  return (
    <div>
      <Plot
        label="Pengeluaran per hari"
        texts={days.map((d) => `${d.day} ${name}: ${text(d.expense)}`)}
        max={max}
        month={month}
        signature={days.map((d) => d.expense).join()}
        bars={days.map((d, i) => <Bar key={d.day} share={barShare(d.expense, max)} x={((i + 0.15) / n) * 100} width={70 / n} order={i / n} className={styles.barOut} />)}
        axis={
          <div className={styles.days} aria-hidden="true">
            {dayTicks(n).map((d) => <span key={d} style={{ left: `${((d - 0.5) / n) * 100}%` }}>{d}</span>)}
          </div>
        }
      />
      <details className={styles.numbers}>
        <summary>Lihat angka per hari</summary>
        <ul aria-label="Pengeluaran per hari" className={styles.plain}>
          {spent.map((d) => <li key={d.date} className={styles.rowSplit}><span>Tanggal {d.day}</span><span>{rp(d.expense)}</span></li>)}
        </ul>
      </details>
    </div>
  );
}

const Hatch = ({ id }: { id: string }) => (
  <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
    <rect width="6" height="6" className={styles.hatchFill} />
    <path d="M0 0v6" className={styles.hatchLine} />
  </pattern>
);

/** Income and expenses of the last months, side by side. Expenses are hatched, so color is not the only difference. */
export function MonthBars({ months, month }: { months: MonthBar[]; month: string }) {
  const { rp, text } = useMoney();
  const id = useSvgId();
  const n = months.length;
  const max = Math.max(...months.flatMap((m) => [m.income, m.expense]));
  const label = (m: MonthBar) => MONTHS[Number(m.month.slice(5)) - 1];
  return (
    <div>
      <Plot
        label="Pemasukan dan pengeluaran per bulan"
        texts={months.map((m) => `${label(m)} ${m.month.slice(0, 4)}: Masuk ${text(m.income)} · Keluar ${text(m.expense)}`)}
        max={max}
        month={month}
        signature={months.map((m) => `${m.income}/${m.expense}`).join()}
        legend={
          <p className={styles.key} aria-hidden="true">
            <span><svg className={styles.keySwatch}><rect width="100%" height="100%" className={styles.barIn} /></svg>Masuk</span>
            <span><svg className={styles.keySwatch}><defs><Hatch id={`${id}k`} /></defs><rect width="100%" height="100%" className={styles.barOut} style={{ fill: `url(#${id}k)` }} /></svg>Keluar</span>
          </p>
        }
        bars={
          <>
            <defs><Hatch id={id} /></defs>
            {months.map((m, i) => (
              <g key={i}>
                <Bar share={barShare(m.income, max)} x={((i + 0.14) / n) * 100} width={34 / n} order={i / n} className={styles.barIn} />
                <Bar share={barShare(m.expense, max)} x={((i + 0.52) / n) * 100} width={34 / n} order={i / n} className={styles.barOut} fill={`url(#${id})`} />
              </g>
            ))}
          </>
        }
        axis={<div className={styles.monthsAxis} aria-hidden="true">{months.map((m) => <span key={m.month}>{label(m)}</span>)}</div>}
      />
      <details className={styles.numbers}>
        <summary>Lihat angka per bulan</summary>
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
                <th scope="row">{label(m)} {m.month.slice(0, 4)}</th>
                <td>{rp(m.income)}</td>
                <td>{rp(m.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
