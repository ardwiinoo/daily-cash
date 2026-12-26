"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { motionMs } from "./motion";
import styles from "./Sheet.module.css";

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** For a sheet with several steps: focus moves to the title when it changes, so the new step is announced. */
  focusTitle?: boolean;
  /** Something was typed and not saved: every indirect way of closing asks first. */
  dirty?: boolean;
  /** The main buttons. They stay in place while the content scrolls. */
  actions?: ReactNode;
  children: ReactNode;
};

/** A drag closes the sheet past this share of its height, or when it is this fast (px per ms). */
const CLOSE_SHARE = 0.25;
const FLICK = 0.5;
/** A finger moves this far before it is clear where it goes. */
const SLOP = 6;

/**
 * Bottom sheet on the native <dialog> (a centered dialog on wide screens): showModal() traps focus and stacks
 * sheets. It can be dragged down, and closes on a tap outside, Esc, or the X. Loaded lazily through LazySheet.
 */
export default function Sheet({ open, onClose, title, focusTitle, dirty = false, actions, children }: SheetProps) {
  const id = useId(); // sheets can be open on top of each other
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stay = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const leaving = useRef(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dlg.showModal();
      // Where a question wants the focus: on the answer that changes nothing.
      dlg.querySelector<HTMLElement>("[data-first]")?.focus();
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

  /** Slides out from where it is now, then really closes; the dialog itself reports through `onClose`. */
  const leave = useCallback(() => {
    const dlg = ref.current;
    if (!dlg || leaving.current) return;
    const ms = motionMs("--motion-base");
    if (!ms || !dlg.animate) return dlg.close();
    leaving.current = true;
    const wide = getComputedStyle(dlg).getPropertyValue("--sheet-out").trim();
    dlg.animate({ opacity: 0 }, { duration: ms, pseudoElement: "::backdrop", fill: "forwards" });
    const out = dlg.animate(wide === "fade" ? { opacity: 0 } : { transform: "translateY(100%)" }, { duration: ms, easing: "ease-in", fill: "forwards" });
    out.finished.catch(() => undefined).then(() => {
      leaving.current = false;
      if (dlg.isConnected) dlg.close();
      out.cancel();
    });
  }, []);

  const request = useCallback(() => {
    if (dirty) setAsking(true);
    else leave();
  }, [dirty, leave]);

  useEffect(() => {
    if (asking) stay.current?.querySelector("button")?.focus();
  }, [asking]);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    dlg.addEventListener("dismiss", leave);
    return () => dlg.removeEventListener("dismiss", leave);
  }, [leave]);

  useEffect(() => {
    // Dragging. Native listeners, because the page may only be kept from scrolling in a listener that is not passive.
    const dlg = ref.current;
    if (!dlg) return;
    let start: { x: number; y: number; t: number; content: boolean } | null = null;
    let dy = 0;
    let dragging = false;
    let last = { y: 0, t: 0, v: 0 };

    const down = (e: TouchEvent) => {
      const el = e.target as Element;
      start = null;
      dragging = false;
      // Another sheet on top, a sorting handle, or a second finger is not ours.
      if (e.touches.length !== 1 || el.closest("dialog") !== dlg || el.closest("[data-no-drag]") || dlg.dataset.fixed || getComputedStyle(dlg).getPropertyValue("--sheet-out").trim() === "fade") return;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp, content: !!body.current?.contains(el) };
      last = { y: t.clientY, t: e.timeStamp, v: 0 };
      dy = 0;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const by = t.clientY - start.y;
      if (!dragging) {
        if (Math.abs(by) < SLOP && Math.abs(t.clientX - start.x) < SLOP) return;
        // Content that can still scroll up, or a movement up or sideways, belongs to the content.
        if (by <= 0 || Math.abs(t.clientX - start.x) > by || (start.content && (body.current?.scrollTop ?? 0) > 0)) {
          start = null;
          return;
        }
        dragging = true;
        dlg.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, by);
      if (e.timeStamp > last.t) last = { y: t.clientY, t: e.timeStamp, v: (t.clientY - last.y) / (e.timeStamp - last.t) };
      dlg.style.transform = `translateY(${dy}px)`; // token-ok: follows the finger
    };
    const up = (e: TouchEvent) => {
      if (!dragging) return;
      start = null;
      dragging = false;
      const quick = last.v > FLICK && e.timeStamp - last.t < 80;
      const away = e.type === "touchend" && (dy > dlg.offsetHeight * CLOSE_SHARE || quick);
      if (away && !dirty) return leave();
      dlg.style.transition = "";
      dlg.style.transform = "";
      if (away) setAsking(true);
    };
    dlg.addEventListener("touchstart", down, { passive: true });
    dlg.addEventListener("touchmove", move, { passive: false });
    dlg.addEventListener("touchend", up);
    dlg.addEventListener("touchcancel", up);
    return () => {
      dlg.removeEventListener("touchstart", down);
      dlg.removeEventListener("touchmove", move);
      dlg.removeEventListener("touchend", up);
      dlg.removeEventListener("touchcancel", up);
    };
  }, [dirty, leave]);

  useEffect(() => {
    // The on-screen keyboard. Some browsers shrink the page, others (iPhone) only the visible part of it.
    const dlg = ref.current;
    const seen = window.visualViewport;
    if (!dlg || !seen) return;
    const fit = () => {
      const hidden = Math.max(0, window.innerHeight - seen.height - seen.offsetTop);
      const typing = hidden > 0 && seen.scale === 1;
      dlg.style.setProperty("--seen", typing ? `${seen.height}px` : ""); // token-ok: measured
      dlg.style.setProperty("--under", typing ? `${hidden}px` : ""); // token-ok: measured
      const at = document.activeElement;
      if (at && body.current?.contains(at)) at.scrollIntoView({ block: "nearest" });
    };
    seen.addEventListener("resize", fit);
    return () => seen.removeEventListener("resize", fit);
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={id}
      onClose={(e) => {
        // A sheet opened from this one reports its own closing here too.
        if (e.target === e.currentTarget) onClose();
      }}
      // Esc, or the system's back gesture where the browser turns it into a request to close.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        request();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || (e.target as Element).closest("dialog") !== e.currentTarget) return;
        e.preventDefault(); // a second Esc in a row would otherwise close without asking
        request();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) request();
      }}
    >
      <header className={styles.head}>
        <span className={styles.handle} aria-hidden="true" />
        <h2 id={id} ref={heading} tabIndex={focusTitle ? -1 : undefined} className={styles.title}>
          {title}
        </h2>
        <button type="button" className={styles.close} aria-label="Tutup" onClick={request}>
          <Icon name="close" className={styles.icon} />
        </button>
      </header>
      <div ref={body} className={styles.body} data-scroll>
        {children}
      </div>
      {asking ? (
        <div ref={stay} className={`${styles.foot} ${styles.ask}`} role="group" aria-label="Buang perubahan?">
          <p role="alert">Buang perubahan? Yang sudah kamu isi belum disimpan.</p>
          <Button onClick={() => setAsking(false)}>Lanjut mengisi</Button>
          <Button variant="danger" onClick={leave}>Buang</Button>
        </div>
      ) : actions ? (
        <div className={styles.foot}>{actions}</div>
      ) : null}
    </dialog>
  );
}
