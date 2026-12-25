"use client";

import { useState } from "react";
import { Button } from "./Button";
import styles from "./controls.module.css";
import field from "./Field.module.css";
import { focusFirst, PickerField } from "./PickerField";

const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => two(i));
const STEPS = Array.from({ length: 12 }, (_, i) => two(i * 5));

type Props = { label: string; value: string; onChange: (time: string) => void };

/** A time of day ("HH:MM"), shown the Indonesian way as "19.30". */
export function TimeField({ label, value, onChange }: Props) {
  return (
    <PickerField label={label} shown={value.replace(":", ".")} icon="clock">
      {(close) => <Clock value={value} onDone={(t) => { onChange(t); close(); }} />}
    </PickerField>
  );
}

function Clock({ value, onDone }: { value: string; onDone: (time: string) => void }) {
  const [hour, setHour] = useState(value.slice(0, 2));
  const [minute, setMinute] = useState(value.slice(3, 5));
  const minutes = STEPS.includes(value.slice(3, 5)) ? STEPS : [...STEPS, value.slice(3, 5)].sort();
  const part = (name: string, all: string[], now: string, set: (v: string) => void) => (
    <div className={field.field}>
      <span className={field.label} id={`time-${name}`}>{name}</span>
      <div role="group" aria-labelledby={`time-${name}`} className={styles.time}>
        {all.map((v) => (
          <button key={v} type="button" className={styles.cell} aria-label={`${name} ${v}`} aria-pressed={v === now} ref={name === "Jam" && v === now ? focusFirst : undefined} onClick={() => set(v)}>{v}</button>
        ))}
      </div>
    </div>
  );
  return (
    <div className={styles.calendar}>
      {part("Jam", HOURS, hour, setHour)}
      {part("Menit", minutes, minute, setMinute)}
      <Button onClick={() => onDone(`${hour}:${minute}`)}>Pakai jam ini</Button>
    </div>
  );
}
