"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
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
  const id = useId(); // sheets can be open on top of each other
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dlg.showModal();
    }
    if (!open && dlg.open) dlg.close();
  }, [open]);

  useEffect(() => {
    // Most sheets are removed while open (a choice was made), and then the browser does not give the focus back.
    const dlg = ref.current;
    return () => {
      queueMicrotask(() => {
        if (!dlg?.isConnected && document.activeElement === document.body && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      });
    };
  }, []);

  useEffect(() => {
    if (open && focusTitle) heading.current?.focus();
  }, [open, focusTitle, title]);

  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby={id} onClose={(e) => {
      // A sheet opened from this one reports its own closing here too.
      if (e.target === e.currentTarget) onClose();
    }}>
      <h2 id={id} ref={heading} tabIndex={focusTitle ? -1 : undefined} className={styles.title}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
