"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import styles from "./app.module.css";
import look from "./badge.module.css";

type Item = { id: string; label: string };
type Props<T extends Item> = {
  label: string;
  items: T[];
  disabled?: boolean;
  /** The item was let go before another one, or at the end (`null`). */
  onPlace: (id: string, beforeId: string | null) => void;
  children: (item: T) => ReactNode;
};

/** How near to the edge of the scrolling area a held row makes it scroll, and how fast (px per frame). */
const EDGE = 48;
const SPEED = 8;

/** A list that is sorted by dragging a handle, or with Space and the arrow keys on it. All rows are equally high. */
export function SortList<T extends Item>({ label, items, disabled, onPlace, children }: Props<T>) {
  const list = useRef<HTMLUListElement>(null);
  /** Which row is held, where it was, and the place it would take now. */
  const [held, setHeld] = useState<{ id: string; from: number; to: number; by: "hand" | "keys" } | null>(null);
  const [said, setSaid] = useState("");
  const focusOn = useRef<string | null>(null);
  const drag = useRef({ y: 0, now: 0, scroll: 0, height: 1, frame: 0 });

  useEffect(() => {
    // Moving a row in the page takes the focus away from its handle.
    if (focusOn.current) list.current?.querySelector<HTMLElement>(`[data-id="${focusOn.current}"] button`)?.focus();
    focusOn.current = null;
  }, [items]);
  useEffect(() => () => cancelAnimationFrame(drag.current.frame), []);

  const row = (id: string) => list.current?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;
  const area = () => list.current?.closest<HTMLElement>("[data-scroll]") ?? null;
  const place = (n: number) => `${n + 1} dari ${items.length}`;

  function finish(id: string, from: number, to: number) {
    setHeld(null);
    if (from === to) return;
    const rest = items.filter((i) => i.id !== id);
    onPlace(id, rest[to]?.id ?? null);
  }

  function follow(id: string, from: number) {
    const d = drag.current;
    const dy = d.now - d.y + ((area()?.scrollTop ?? 0) - d.scroll);
    const el = row(id);
    if (el) el.style.transform = `translateY(${dy}px)`; // token-ok: follows the finger
    const to = Math.max(0, Math.min(items.length - 1, from + Math.round(dy / d.height)));
    setHeld((h) => (h && h.to !== to ? { ...h, to } : h));
  }

  function grab(e: PointerEvent<HTMLElement>, id: string, from: number) {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, now: e.clientY, scroll: area()?.scrollTop ?? 0, height: row(id)?.offsetHeight || 1, frame: 0 };
    setHeld({ id, from, to: from, by: "hand" });
    const tick = () => {
      const box = area();
      if (box) {
        const r = box.getBoundingClientRect();
        const by = drag.current.now < r.top + EDGE ? -SPEED : drag.current.now > r.bottom - EDGE ? SPEED : 0;
        const before = box.scrollTop;
        if (by) box.scrollTop += by;
        if (box.scrollTop !== before) follow(id, from);
      }
      drag.current.frame = requestAnimationFrame(tick);
    };
    drag.current.frame = requestAnimationFrame(tick);
  }

  function release(id: string, keep: boolean) {
    cancelAnimationFrame(drag.current.frame);
    const el = row(id);
    if (el) el.style.transform = "";
    if (!held || held.by !== "hand") return;
    if (keep) finish(id, held.from, held.to);
    else setHeld(null);
  }

  function keys(e: KeyboardEvent, item: T, i: number) {
    if (disabled) return;
    const mine = held?.id === item.id ? held : null;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!mine) {
        setHeld({ id: item.id, from: i, to: i, by: "keys" });
        return setSaid(`${item.label} dipegang, urutan ${place(i)}. Panah atas atau bawah untuk memindahkan, spasi untuk menaruh, Esc untuk batal.`);
      }
      focusOn.current = item.id;
      finish(item.id, mine.from, mine.to);
      return setSaid(`${item.label} ditaruh di urutan ${place(mine.to)}.`);
    }
    if (!mine) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // the sheet stays open
      setHeld(null);
      return setSaid(`Batal. ${item.label} tetap di urutan ${place(mine.from)}.`);
    }
    const to = e.key === "ArrowUp" ? mine.to - 1 : e.key === "ArrowDown" ? mine.to + 1 : null;
    if (to === null || to < 0 || to >= items.length) return;
    e.preventDefault();
    setHeld({ ...mine, to });
    setSaid(`Urutan ${place(to)}.`);
  }

  /** How many rows an item has to step aside, or for the keyboard, how far the held row itself goes. */
  const shift = (i: number) => {
    if (!held) return 0;
    if (i === held.from) return held.by === "keys" ? held.to - held.from : 0;
    if (i > held.from && i <= held.to) return -1;
    if (i < held.from && i >= held.to) return 1;
    return 0;
  };

  return (
    <>
      <ul ref={list} className={styles.card} data-sorting={held ? true : undefined} aria-label={label}>
        {items.map((item, i) => {
          const mine = held?.id === item.id;
          const by = shift(i);
          return (
            <li key={item.id} data-id={item.id} data-held={mine || undefined} className={look.sortRow} style={mine && held.by === "hand" ? undefined : { transform: by ? `translateY(${by * 100}%)` : undefined }}>
              <button
                type="button"
                className={look.grip}
                data-no-drag
                aria-label={`Geser ${item.label}`}
                aria-pressed={mine}
                onPointerDown={(e) => grab(e, item.id, i)}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId) || !held) return;
                  drag.current.now = e.clientY;
                  follow(item.id, held.from);
                }}
                onPointerUp={() => release(item.id, true)}
                onPointerCancel={() => release(item.id, false)}
                onKeyDown={(e) => keys(e, item, i)}
                onBlur={() => held?.by === "keys" && setHeld(null)}
              >
                <svg viewBox="0 0 24 24" className={look.gripIcon} aria-hidden="true" focusable="false">
                  <path d="M9 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM15 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM9 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM15 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM9 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM15 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" />
                </svg>
              </button>
              {children(item)}
            </li>
          );
        })}
      </ul>
      <p aria-live="assertive" className={styles.sr}>{said}</p>
    </>
  );
}
