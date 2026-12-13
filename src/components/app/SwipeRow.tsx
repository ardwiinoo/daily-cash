"use client";

import { useRef, useState, type ReactNode } from "react";

// Dipisah dari EntryRow supaya halaman Catat (yang tidak memakai geser) tidak memuat kodenya.

const THRESHOLD = 96;

/** Geser ke kiri untuk menghapus (dengan Urungkan di pemanggil). Mouse dan sentuh lewat pointer events. */
export function SwipeRow({ children, onSwipeDelete }: { children: ReactNode; onSwipeDelete: () => void }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startX = useRef<number | null>(null);
  const moved = useRef(false);

  return (
    <div className="dc-swipe" data-testid="swipe-row">
      <span className="dc-swipe-hint" aria-hidden="true">
        Hapus
      </span>
      <div
        className="dc-swipe-inner"
        data-drag={dragging}
        style={{ transform: `translateX(${dx}px)` }} /* token-ok: offset gestur saat runtime */
        onPointerDown={(e) => {
          startX.current = e.clientX;
          moved.current = false;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (startX.current === null) return;
          const d = Math.min(0, e.clientX - startX.current);
          if (Math.abs(d) > 6) moved.current = true;
          setDx(d);
        }}
        onPointerUp={() => {
          const hit = dx <= -THRESHOLD;
          startX.current = null;
          setDragging(false);
          setDx(0);
          if (hit) onSwipeDelete();
        }}
        onPointerCancel={() => {
          startX.current = null;
          setDragging(false);
          setDx(0);
        }}
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
