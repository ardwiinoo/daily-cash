"use client";

import { useLayoutEffect, useRef } from "react";
import { motionMs } from "@/components/motion";
import styles from "./charts.module.css";
import { typed, useMoney } from "./money";

const ease = (t: number) => 1 - (1 - t) ** 3;

/**
 * An amount that counts from its last value (0 at first) to the new one. The element's text is always the final
 * amount: it keeps the space and is what assistive technology reads. The moving digits are painted over it by CSS. A hidden amount does not count.
 */
export function Count({ value, signed = false, waiting = false }: { value: number; signed?: boolean; waiting?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const money = useMoney();
  const { hidden } = money;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || waiting) return;
    if (hidden) return void (last.current = value);
    const from = last.current ?? 0;
    const ms = motionMs(last.current === null ? "--motion-chart-total" : "--motion-chart");
    last.current = value;
    if (ms === 0 || from === value) return;
    let frame = 0;
    let start: number | null = null;
    const show = (n: number) => el.setAttribute("data-now", `${signed && n < 0 ? "−" : ""}${typed(n)}`);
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
  }, [value, waiting, hidden, signed]);

  return <span ref={ref} className={styles.count}>{signed ? money.signed(value) : money.rp(value)}</span>;
}
