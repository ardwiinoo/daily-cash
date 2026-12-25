"use client";

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { barShare, dayTicks, donutArcs, sliceTones, slotAt } from "@/lib/domain/chart";
import { MONTHS, MONTHS_LONG } from "@/lib/domain/dates";
import { formatRupiah } from "@/lib/domain/money";
import type { DayBar, MonthBar, Slice } from "@/lib/domain/summary";
import styles from "./charts.module.css";
import { Count } from "./Count";
import { useDraw } from "./useDraw";

const TONES = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7"] as const;
const rp = (n: number) => `Rp ${formatRupiah(n)}`;
const vars = (v: Record<string, string | number>) => v as CSSProperties;
/** useId() may contain characters that are not valid inside url(#...). */
const useSvgId = () => `c${useId().replace(/\W/g, "")}`;
const keyOf = (s: Slice) => s.id ?? s.name;
const sizeFor = (n: number) => (n >= 1_000_000_000 ? styles.totalTiny : n >= 100_000_000 ? styles.totalSmall : undefined);

/** Expenses by category: a ring with the total, or the chosen category, inside, and a list that carries the same numbers. */
export function Donut({ slices, total, order, month }: { slices: Slice[]; total: number; order: string[]; month: string }) {
  const id = useSvgId();
  const signature = `${month}:${slices.map((s) => `${keyOf(s)}=${s.amount}`).join()}`;
  const { ref, phase } = useDraw(signature);
  const [chosen, setChosen] = useState<{ month: string; key: string } | null>(null);
  const picked = chosen?.month === month ? slices.find((s) => keyOf(s) === chosen.key) : undefined;
  const arcs = donutArcs(slices.map((s) => s.amount), 50, 50, 46, 33);
  const tones = sliceTones(slices, order);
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
              return <path key={keyOf(s)} d={a.path} data-slice={s.name} data-tone={TONES[tones[i]]} data-off={picked ? picked !== s : undefined} data-on={picked === s || undefined} className={`${styles.slice} ${styles[TONES[tones[i]]]}`} onClick={() => toggle(s)} />;
            })}
          </g>
        </svg>
        <p className={styles.donutTotal} aria-live="polite">
          {picked ? (
            <>
              <span className={styles.pickedName}>{picked.name}</span>
              <strong className={sizeFor(picked.amount)}>{rp(picked.amount)}</strong>
              <span className={styles.statLabel}>{picked.pct}%</span>
            </>
          ) : (
            <>
              <span className={styles.statLabel}>Total keluar</span>
              <strong className={sizeFor(total)}><Count value={total} format={rp} waiting={phase === "hidden"} /></strong>
            </>
          )}
        </p>
      </div>
      <ul className={styles.legend} aria-label="Rincian pengeluaran per kategori">
        {slices.map((s, i) => (
          <li key={keyOf(s)}>
            <button type="button" className={styles.legendItem} aria-pressed={picked === s} onClick={() => toggle(s)}>
              <span className={`${styles.swatch} ${styles[TONES[tones[i]]]}`} aria-hidden="true" />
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

type PlotProps = {
  label: string;
  /** What each place reads as, for the line above the chart and for assistive technology. */
  texts: string[];
  max: number;
  month: string;
  signature: string;
  bars: ReactNode;
  axis: ReactNode;
  legend?: ReactNode;
};

/**
 * The frame both bar charts share: a line with the chosen value, the highest amount, the plot, and its labels.
 * The whole plot is one control. A single day is very narrow on a phone, so the nearest place is chosen.
 */
function Plot({ label, texts, max, month, signature, bars, axis, legend }: PlotProps) {
  const { ref, phase } = useDraw(signature);
  const [chosen, setChosen] = useState<{ month: string; at: number } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const before = useRef(chosen);
  const picked = chosen?.month === month && chosen.at < texts.length ? chosen.at : null;
  const at = preview !== null && preview < texts.length ? preview : picked;
  const choose = (i: number) => setChosen({ month, at: Math.max(0, Math.min(texts.length - 1, i)) });
  const under = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return slotAt(e.clientX - box.left, box.width, texts.length);
  };

  function onKeyDown(e: KeyboardEvent) {
    const now = picked ?? -1;
    if (e.key === "Escape") return setChosen(null);
    const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: texts.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    choose(to);
  }

  return (
    <div className={styles.chart}>
      <p className={styles.readout} data-empty={at === null} aria-hidden="true">{at === null ? "Sentuh grafik untuk melihat angkanya." : texts[at]}</p>
      {legend}
      <p className={styles.top}><span className={styles.sr}>Tertinggi </span>{rp(max)}</p>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={texts.length}
        aria-valuenow={(picked ?? 0) + 1}
        aria-valuetext={picked === null ? "Belum ada yang dipilih" : texts[picked]}
        className={styles.plot}
        data-phase={phase}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          before.current = chosen;
          e.currentTarget.setPointerCapture(e.pointerId);
          choose(under(e));
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) choose(under(e));
          else if (e.pointerType === "mouse") setPreview(under(e));
        }}
        onPointerLeave={() => setPreview(null)}
        // The finger turned out to scroll the page: nothing was chosen.
        onPointerCancel={() => setChosen(before.current)}
      >
        <svg className={styles.bars} aria-hidden="true" focusable="false">
          {at === null ? null : <rect x={`${(at / texts.length) * 100}%`} y="0" width={`${100 / texts.length}%`} height="100%" className={styles.band} />}
          <g data-picked={at !== null || undefined}>{bars}</g>
        </svg>
      </div>
      {axis}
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
  const max = Math.max(...days.map((d) => d.expense));
  const name = MONTHS_LONG[Number(month.slice(5)) - 1];
  const spent = days.filter((d) => d.expense > 0);
  const n = days.length;
  return (
    <div>
      <Plot
        label="Pengeluaran per hari"
        texts={days.map((d) => `${d.day} ${name}: ${rp(d.expense)}`)}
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
  const id = useSvgId();
  const n = months.length;
  const max = Math.max(...months.flatMap((m) => [m.income, m.expense]));
  const label = (m: MonthBar) => MONTHS[Number(m.month.slice(5)) - 1];
  return (
    <div>
      <Plot
        label="Pemasukan dan pengeluaran per bulan"
        texts={months.map((m) => `${label(m)} ${m.month.slice(0, 4)}: Masuk ${rp(m.income)} · Keluar ${rp(m.expense)}`)}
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
