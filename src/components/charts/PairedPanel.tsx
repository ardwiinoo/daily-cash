"use client";

import Link from "next/link";
import { useMemo } from "react";
import { monthlyComparison } from "@/lib/domain/summary-series";
import type { Entry } from "@/lib/domain/history";
import PairedBars from "./PairedBars";

/** Hitung perbandingan 6 bulan lalu gambar batang berpasangan. Dimuat malas (di bawah layar). */
export default function PairedPanel({ byMonth, month }: { byMonth: Record<string, Entry[]>; month: string }) {
  const pairs = useMemo(() => monthlyComparison(byMonth, month), [byMonth, month]);
  if (!pairs.some((p) => p.in > 0 || p.out > 0)) {
    return (
      <div className="dc-empty" data-testid="empty-state">
        <p>Belum ada catatan dalam 6 bulan ini.</p>
        <Link href="/" className="dc-link">Catat pengeluaran</Link>
      </div>
    );
  }
  return <PairedBars pairs={pairs} />;
}
