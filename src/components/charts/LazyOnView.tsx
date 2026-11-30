"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Memuat bagian di bawah layar hanya saat masuk area tampil (IntersectionObserver). Kodenya (React.lazy di
 * pemanggil) terunduh saat itu, bukan di muatan awal (anggaran JS awal, PRD 9.2). Tempat sudah memegang tinggi
 * perkiraan (token) agar tata letak tidak bergeser.
 */
export default function LazyOnView({ slot, size, children }: { slot: string; size: "daily" | "paired" | "reminder" | "data"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    if (!("IntersectionObserver" in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px" }, // token-ok: margin pengamat, bukan gaya
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return (
    <div ref={ref} data-lazy-slot={slot} className={`dc-lazy dc-lazy-${size}`}>
      {seen ? <Suspense fallback={null}>{children}</Suspense> : null}
    </div>
  );
}
