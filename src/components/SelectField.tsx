"use client";

import type { KeyboardEvent, ReactNode } from "react";
import styles from "./controls.module.css";
import { Icon } from "./Icon";
import { focusFirst, PickerField } from "./PickerField";

export type Option = { value: string; label: string; mark?: ReactNode };
type Props = { label: string; value: string; options: Option[]; onChange: (value: string) => void };

/** Moves focus among the options of a list with the arrow keys, Home, and End. */
function move(e: KeyboardEvent<HTMLElement>) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
  if (to === null) return;
  e.preventDefault();
  all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
}

/** One of many options, picked from a list in a sheet. For two or three fixed options use ChoiceChips. */
export function SelectField({ label, value, options, onChange }: Props) {
  const known = options.some((o) => o.value === value);
  return (
    <PickerField label={label} shown={options.find((o) => o.value === value)?.label ?? ""} icon="down" mark={options.find((o) => o.value === value)?.mark}>
      {(close) => (
        <div role="listbox" aria-label={label} className={styles.options} onKeyDown={move}>
          {options.map((o, i) => {
            const on = o.value === value;
            const first = on || (!known && i === 0);
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={on}
                tabIndex={first ? 0 : -1}
                ref={first ? focusFirst : undefined}
                className={styles.option}
                onClick={() => {
                  onChange(o.value);
                  close();
                }}
              >
                <span className={styles.shown}>{o.mark}{o.label}</span>
                {on ? <Icon name="check" className={styles.icon} /> : null}
              </button>
            );
          })}
        </div>
      )}
    </PickerField>
  );
}
