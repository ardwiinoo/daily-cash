"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, dateLong, MAX_DATE, MIN_DATE, MONTHS, MONTHS_LONG, monthGrid, monthRange, shiftDate, WEEKDAYS } from "@/lib/domain/dates";
import { Button } from "./Button";
import styles from "./controls.module.css";
import { MonthNav } from "./MonthNav";
import { focusFirst } from "./PickerField";

type Props = { value: string; today: string; min?: string; max?: string; onPick: (date: string) => void; onClear?: () => void };

const clamp = (d: string, min: string, max: string) => (d < min ? min : d > max ? max : d);

/** A month of days to pick from, with a view of twelve months for dates further away. */
export function Calendar({ value, today, min = MIN_DATE, max = MAX_DATE, onPick, onClear }: Props) {
  const [at, setAt] = useState(() => clamp(value || today, min, max));
  const [months, setMonths] = useState(false);
  const day = useRef<HTMLButtonElement>(null);
  const byKey = useRef(false);

  useEffect(() => {
    // Only keys move the focus; tapping the month arrows leaves it on the arrow.
    if (byKey.current) day.current?.focus();
    byKey.current = false;
  }, [at, months]);

  const go = (d: string) => setAt(clamp(d, min, max));
  const key = at.slice(0, 7);
  const year = Number(at.slice(0, 4));

  function onKeyDown(e: KeyboardEvent) {
    const weekday = new Date(`${at}T00:00:00Z`).getUTCDay();
    const to: Record<string, string> = {
      ArrowLeft: addDays(at, -1),
      ArrowRight: addDays(at, 1),
      ArrowUp: addDays(at, -7),
      ArrowDown: addDays(at, 7),
      Home: addDays(at, -weekday),
      End: addDays(at, 6 - weekday),
      PageUp: shiftDate(at, -1),
      PageDown: shiftDate(at, 1),
    };
    if (!to[e.key]) return;
    e.preventDefault();
    byKey.current = true;
    go(to[e.key]);
  }

  if (months)
    return (
      <div className={styles.calendar}>
        <MonthNav unit="Tahun" onPrevious={() => go(shiftDate(at, -12))} onNext={() => go(shiftDate(at, 12))} previousDisabled={`${year - 1}-12-31` < min} nextDisabled={`${year + 1}-01-01` > max}>
          <strong aria-live="polite">{year}</strong>
        </MonthNav>
        <div className={styles.months}>
          {MONTHS.map((m, i) => {
            const k = `${at.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
            return (
              <button
                key={m}
                type="button"
                className={styles.cell}
                aria-label={`${MONTHS_LONG[i]} ${year}`}
                aria-pressed={k === key}
                disabled={`${k}-31` < min || `${k}-01` > max}
                onClick={() => {
                  byKey.current = true;
                  go(shiftDate(at, i + 1 - Number(at.slice(5, 7))));
                  setMonths(false);
                }}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>
    );

  return (
    <div className={styles.calendar}>
      <MonthNav onPrevious={() => go(shiftDate(at, -1))} onNext={() => go(shiftDate(at, 1))} previousDisabled={monthRange(at).from <= min} nextDisabled={monthRange(at).to >= max}>
        <button type="button" className={styles.monthName} onClick={() => setMonths(true)} aria-label={`${MONTHS_LONG[Number(at.slice(5, 7)) - 1]} ${year}, ganti bulan atau tahun`}>
          {MONTHS_LONG[Number(at.slice(5, 7)) - 1]} {year}
        </button>
      </MonthNav>
      <table role="grid" aria-label={`${MONTHS_LONG[Number(at.slice(5, 7)) - 1]} ${year}`} className={styles.grid} onKeyDown={onKeyDown}>
        <thead>
          <tr>{WEEKDAYS.map((w) => <th key={w} scope="col" abbr={w}>{w.slice(0, 3)}</th>)}</tr>
        </thead>
        <tbody>
          {monthGrid(at).map((week, i) => (
            <tr key={i}>
              {week.map((d, j) =>
                d === null ? (
                  <td key={j} />
                ) : (
                  <td key={d} aria-selected={d === value}>
                    <button
                      type="button"
                      ref={(el) => {
                        if (d !== at) return;
                        day.current = el;
                        focusFirst(el);
                      }}
                      tabIndex={d === at ? 0 : -1}
                      className={styles.cell}
                      aria-label={dateLong(d)}
                      aria-current={d === today ? "date" : undefined}
                      data-on={d === value}
                      disabled={d < min || d > max}
                      onClick={() => onPick(d)}
                    >
                      {Number(d.slice(8))}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.chips}>
        {today >= min && today <= max ? <Button variant="secondary" onClick={() => onPick(today)}>Hari ini</Button> : null}
        {onClear ? <Button variant="ghost" onClick={onClear}>Kosongkan</Button> : null}
      </div>
    </div>
  );
}
