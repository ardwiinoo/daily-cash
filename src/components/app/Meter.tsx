"use client";

import type { CSSProperties } from "react";
import styles from "./charts.module.css";
import { useDraw } from "./useDraw";

/** How much of a target is used. Full above 100%; the text next to it says the real share. */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const share = Math.min(1, value / max);
  const { ref, phase } = useDraw(String(share));
  return (
    <div ref={ref} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className={styles.meter} data-phase={phase}>
      <span className={styles.meterFill} style={{ "--rest": `${(share - 1) * 100}%` } as CSSProperties} />
    </div>
  );
}
