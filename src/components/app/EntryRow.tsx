"use client";

import { useRef, useState, type ReactNode } from "react";
import { categoryById, type Category } from "@/lib/domain/categories";
import type { Entry } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";

export function EntryRow({ entry, categories, onOpen }: { entry: Entry; categories: Category[]; onOpen: (id: string) => void }) {
  const cat = categoryById(categories, entry.cat);
  const time = /T(\d{2}:\d{2})/.exec(entry.ts)?.[1] ?? "";
  return (
    <button type="button" className="dc-row-btn" onClick={() => onOpen(entry.id)} data-testid="entry-row" data-entry-id={entry.id}>
      <span className="dc-dot" data-color={cat?.warna ?? "lavender"} aria-hidden="true">
        {cat?.ikon ?? "📦"}
      </span>
      <span className="dc-row-main">
        <span className="dc-row-title">{cat?.nama ?? "Tanpa kategori"}</span>
        <span className="dc-row-sub">
          {entry.note || time}
          {entry.pending ? " · menunggu sinkron" : ""}
        </span>
      </span>
      <span className={entry.type === "in" ? "dc-money-in" : "dc-money-out"}>
        {entry.type === "in" ? "+" : "-"}
        {formatRupiah(entry.amt)}
      </span>
    </button>
  );
}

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
