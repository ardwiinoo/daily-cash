"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { slotAt } from "@/lib/domain/chart";
import styles from "./charts.module.css";
import { spoken, useMoney } from "./money";
import { useDraw } from "./useDraw";

type PlotProps = {
  /** Where the places lie, from 0 to 1. Without it they are equally wide. */
  spots?: number[];
  label: string;
  /** What each place reads as, for the line above the chart and for assistive technology. */
  texts: string[];
  /** The highest amount, written at the top line. */
  max: number;
  month: string;
  signature: string;
  bars: ReactNode;
  axis: ReactNode;
  legend?: ReactNode;
};

/**
 * The frame all bar and line charts share: a line with the chosen value, the highest amount, the plot, and its labels.
 * The whole plot is one control. A single day is very narrow on a phone, so the nearest place is chosen.
 */
export function Plot({ spots, label, texts, max, month, signature, bars, axis, legend }: PlotProps) {
  const { rp } = useMoney();
  const { ref, phase } = useDraw(signature);
  const [chosen, setChosen] = useState<{ month: string; at: number } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const before = useRef(chosen);
  const picked = chosen?.month === month && chosen.at < texts.length ? chosen.at : null;
  const at = preview !== null && preview < texts.length ? preview : picked;
  const choose = (i: number) => setChosen({ month, at: Math.max(0, Math.min(texts.length - 1, i)) });
  const under = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!spots) return slotAt(e.clientX - box.left, box.width, texts.length);
    const x = (e.clientX - box.left) / box.width;
    return spots.reduce((best, s, i) => (Math.abs(s - x) < Math.abs(spots[best] - x) ? i : best), 0);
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
        aria-valuetext={picked === null ? "Belum ada yang dipilih" : spoken(texts[picked])}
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
          {at === null ? null : spots ? <line x1={`${spots[at] * 100}%`} x2={`${spots[at] * 100}%`} y1="0" y2="100%" className={styles.band} /> : <rect x={`${(at / texts.length) * 100}%`} y="0" width={`${100 / texts.length}%`} height="100%" className={styles.band} />}
          <g data-picked={at !== null || undefined}>{bars}</g>
        </svg>
      </div>
      {axis}
    </div>
  );
}
