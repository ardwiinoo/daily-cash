"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Sheet bawah memakai <dialog> bawaan: fokus terkunci di dalam, Esc menutup,
 * latar di belakang tidak bisa disentuh. Pengganti window.alert/confirm.
 */
export default function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dc-sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // ketuk latar
      }}
    >
      <div className="dc-sheet-body">
        <div className="dc-sheet-grip" aria-hidden="true" />
        <h2 id={titleId} className="dc-sheet-title">
          {title}
        </h2>
        {open ? children : null}
      </div>
    </dialog>
  );
}
