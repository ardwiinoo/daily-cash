"use client";

import { useId, useState, type ReactNode } from "react";
import controls from "./controls.module.css";
import field from "./Field.module.css";
import { Icon } from "./Icon";
import { LazySheet } from "./LazySheet";

type Props = {
  label: string;
  /** The current choice in words; empty shows the placeholder. */
  shown: string;
  placeholder?: string;
  icon: "calendar" | "clock" | "down";
  error?: string;
  /** Drawn in front of the current choice. */
  mark?: ReactNode;
  children: (close: () => void) => ReactNode;
};

/** Marks the element that gets focus when the sheet opens: showModal() looks for this attribute. */
export const focusFirst = (el: HTMLElement | null) => el?.setAttribute("autofocus", "");

/** A field that shows a choice and opens a sheet to change it. The sheet returns focus here when it closes. */
export function PickerField({ label, shown, placeholder = "Belum dipilih", icon, error, mark, children }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className={field.field}>
      <span id={`${id}-l`} className={field.label}>{label}</span>
      <button type="button" className={`${field.input} ${controls.trigger}`} aria-haspopup="dialog" aria-labelledby={`${id}-l ${id}-v`} data-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} onClick={() => setOpen(true)}>
        <span id={`${id}-v`} className={`${controls.shown} ${shown ? "" : controls.placeholder}`}>{mark}{shown || placeholder}</span>
        <Icon name={icon} className={controls.icon} />
      </button>
      {error ? <p id={`${id}-e`} className={field.error}>{error}</p> : null}
      {open ? <LazySheet open onClose={close} title={label}>{children(close)}</LazySheet> : null}
    </div>
  );
}
