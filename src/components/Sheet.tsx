"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Sheet.module.css";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** For a sheet with several steps: focus moves to the title when it changes, so the new step is announced. */
  focusTitle?: boolean;
  children: ReactNode;
};

/**
 * Bottom sheet on the native <dialog>: showModal() traps focus, Esc closes it, and the
 * browser restores focus to the opener. Loaded lazily through LazySheet.
 */
export default function Sheet({ open, onClose, title, focusTitle, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  useEffect(() => {
    if (open && focusTitle) heading.current?.focus();
  }, [open, focusTitle, title]);

  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby="sheet-title" onClose={onClose}>
      <h2 id="sheet-title" ref={heading} tabIndex={focusTitle ? -1 : undefined} className={styles.title}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
