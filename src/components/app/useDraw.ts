"use client";

import { useCallback, useEffect, useState } from "react";

/** hidden: not seen yet. enter: first drawing. change: new values. still: nothing moves. */
export type Phase = "hidden" | "enter" | "change" | "still";

/** A duration token in ms; 0 under reduced motion. */
export function motionMs(name: string): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v.endsWith("ms") ? parseFloat(v) : (parseFloat(v) || 0) * 1000;
}

const quiet = () => typeof IntersectionObserver === "undefined" || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

/**
 * When a chart moves: once when 30% of it is first seen, and again when `signature` (its values) changes.
 * Without a way to observe, or under reduced motion, it is simply there.
 */
export function useDraw(signature: string): { ref: (el: Element | null) => (() => void) | undefined; phase: Phase } {
  const [still] = useState(quiet);
  const [phase, setPhase] = useState<Phase>(still ? "still" : "hidden");
  const [drawn, setDrawn] = useState(signature);
  if (signature !== drawn) {
    setDrawn(signature);
    if (phase !== "hidden" && !still) setPhase("change");
  }

  useEffect(() => {
    if (phase !== "enter" && phase !== "change") return;
    const t = setTimeout(() => setPhase("still"), motionMs(phase === "enter" ? "--motion-chart-total" : "--motion-chart"));
    return () => clearTimeout(t);
  }, [phase, signature]);

  const ref = useCallback(
    (el: Element | null) => {
      if (!el || still) return;
      const seen = new IntersectionObserver(
        (items) => {
          if (!items.some((i) => i.isIntersecting)) return;
          seen.disconnect();
          setPhase((p) => (p === "hidden" ? "enter" : p));
        },
        { threshold: 0.3 },
      );
      seen.observe(el);
      return () => seen.disconnect();
    },
    [still],
  );
  return { ref, phase };
}
