"use client";

import { nowDate } from "@/lib/client/clock";
import { dateShort, todayLocal } from "@/lib/domain/dates";
import { Calendar } from "./Calendar";
import { PickerField } from "./PickerField";

type Props = { label: string; value: string; onChange: (date: string) => void; min?: string; max?: string; optional?: boolean; placeholder?: string; error?: string };

/** A calendar date ("YYYY-MM-DD"), shown in words. An optional date can be cleared. */
export function DateField({ label, value, onChange, min, max, optional, placeholder, error }: Props) {
  return (
    <PickerField label={label} shown={value ? dateShort(value) : ""} placeholder={placeholder} icon="calendar" error={error}>
      {(close) => {
        const pick = (d: string) => {
          onChange(d);
          close();
        };
        return <Calendar value={value} today={todayLocal(nowDate())} min={min} max={max} onPick={pick} onClear={optional && value ? () => pick("") : undefined} />;
      }}
    </PickerField>
  );
}
