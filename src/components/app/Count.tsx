"use client";

import { useLayoutEffect, useRef } from "react";
import styles from "./charts.module.css";
import { motionMs } from "@/components/motion";

const ease = (t: number) => 1 - (1 - t) ** 3;

/**
 * An amount that counts from its last value (0 at first) to the new one. The element's text is always the final
 * amount: it keeps the space and is what assistive technology reads. The moving digits are painted over it by CSS.
 */
export function Count({ value, format, waiting = false }: { value: number; format: (n: number) => string; waiting?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const write = useRef(format);

  useLayoutEffect(() => {
    write.current = format;
  }, [format]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || waiting) return;
    const from = last.current ?? 0;
    const ms = motionMs(last.current === null ? "--motion-chart-total" : "--motion-chart");
    last.current = value;
    if (ms === 0 || from === value) return;
    let frame = 0;
    let start: number | null = null;
    const show = (n: number) => el.setAttribute("data-now", write.current(n));
    const end = () => {
      cancelAnimationFrame(frame);
      el.removeAttribute("data-now");
    };
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / ms);
      if (t >= 1) return end();
      show(Math.round(from + (value - from) * ease(t)));
      frame = requestAnimationFrame(step);
    };
    show(from);
    frame = requestAnimationFrame(step);
    const timer = setTimeout(end, ms); // frames stop in a hidden tab; the amount must still end up right
    return () => {
      clearTimeout(timer);
      end();
    };
  }, [value, waiting]);

  return <span ref={ref} className={styles.count}>{format(value)}</span>;
}
