"use client";

import { useMemo } from "react";
import { daysInMonth } from "@/lib/domain/dates";
import { dailyExpenses } from "@/lib/domain/summary-series";
import type { Entry } from "@/lib/domain/history";
import DailyBars from "./DailyBars";

/** Hitung deret harian lalu gambar batang. Dimuat malas (di bawah layar) bersama logika deretnya. */
export default function DailyPanel({ entries, month, target }: { entries: Entry[]; month: string; target: number }) {
  const daily = useMemo(() => dailyExpenses(entries, month, new Date()), [entries, month]);
  const allowance = target > 0 ? Math.floor(target / daysInMonth(month)) : null;
  return <DailyBars days={daily.days} average={daily.average} allowance={allowance} total={daily.total} />;
}
