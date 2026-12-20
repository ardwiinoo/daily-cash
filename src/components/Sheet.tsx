"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Sheet.module.css";

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode };

/**
 * Bottom sheet on the native <dialog>: showModal() traps focus, Esc closes it, and the
 * browser restores focus to the opener. Loaded lazily through LazySheet.
 */
export default function Sheet({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby="sheet-title" onClose={onClose}>
      <h2 id="sheet-title" className={styles.title}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
