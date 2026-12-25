"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import styles from "./swipe.module.css";

type Props = {
  open: boolean;
  onOpen: (open: boolean) => void;
  onTap: () => void;
  /** Named after the entry, for whoever hears the buttons. */
  name: string;
  onEdit: () => void;
  onDelete: () => void;
  children: ReactNode;
};

/** The finger has to move this far before it is a swipe or a scroll. */
const SLOP = 10;

/** One entry. A finger moves it to the left and finds two actions; a tap opens it, as with a mouse or the keyboard. */
export function SwipeRow({ open, onOpen, onTap, name, onEdit, onDelete, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLButtonElement>(null);
  const at = useRef<{ x: number; y: number; from: number; now: number; swiping: boolean } | null>(null);
  const moved = useRef(false);
  /** The two buttons exist only for a row that was swiped, so a long list stays light. */
  const [used, setUsed] = useState(false);
  const [moving, setMoving] = useState(false);
  const width = () => 2 * (Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--swipe-action")) || 0);

  useEffect(() => {
    if (!open) return;
    // Anything else that happens on the page puts the row back.
    const away = (e: Event) => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) onOpen(false);
    };
    const back = () => onOpen(false);
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("scroll", back, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", back);
    };
  }, [open, onOpen]);

  function move(e: PointerEvent<HTMLElement>) {
    const a = at.current;
    const el = front.current;
    if (!a || !el) return;
    const dx = e.clientX - a.x;
    if (!a.swiping) {
      if (Math.abs(dx) < SLOP && Math.abs(e.clientY - a.y) < SLOP) return;
      if (Math.abs(dx) <= Math.abs(e.clientY - a.y)) return void (at.current = null);
      a.swiping = true;
      moved.current = true;
      setUsed(true);
      setMoving(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      el.style.transition = "none";
    }
    a.now = Math.min(0, Math.max(-width(), a.from + dx));
    el.style.transform = `translateX(${a.now}px)`; // token-ok: follows the finger
  }

  function end(keep: boolean) {
    const a = at.current;
    at.current = null;
    const el = front.current;
    if (!a?.swiping || !el) return;
    setMoving(false);
    el.style.transition = "";
    el.style.transform = "";
    // Past a third of the way, in the direction the finger went.
    const w = width();
    onOpen(keep ? (a.from === 0 ? a.now < -w / 3 : a.now < (-w * 2) / 3) : a.from !== 0);
  }

  return (
    <div ref={box} className={styles.box} data-open={open || undefined}>
      {used ? <div className={styles.actions} inert={!open} data-moving={moving || undefined}>
        <button type="button" className={styles.edit} aria-label={`Ubah ${name}`} onClick={() => { onOpen(false); onEdit(); }}>
          <Icon name="edit" className={styles.icon} />Ubah
        </button>
        <button type="button" className={styles.remove} aria-label={`Hapus ${name}`} onClick={() => { onOpen(false); onDelete(); }}>
          <Icon name="trash" className={styles.icon} />Hapus
        </button>
      </div> : null}
      <button
        ref={front}
        type="button"
        className={styles.front}
        onPointerDown={(e) => {
          moved.current = false;
          if (e.pointerType === "mouse" || !e.isPrimary) return;
          at.current = { x: e.clientX, y: e.clientY, from: open ? -width() : 0, now: 0, swiping: false };
        }}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
        onClick={() => {
          if (moved.current) return;
          if (open) onOpen(false);
          else onTap();
        }}
      >
        {children}
      </button>
    </div>
  );
}
