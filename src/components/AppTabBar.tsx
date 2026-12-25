"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { nowDate } from "@/lib/client/clock";
import { todayLocal } from "@/lib/domain/dates";
import { useApp } from "./app/AppProvider";
import { TabBar } from "./TabBar";
import { useToast } from "./Toast";

/** Tab bar with the Langganan badge. Charges are only looked up when the user has subscriptions. */
export function AppTabBar() {
  const app = useApp();
  const toast = useToast();
  const [count, setCount] = useState(0);
  const subs = app.vault?.subs;
  const skips = app.vault?.skips;
  const wanted = app.status === "ready" && !!subs && subs.length > 0;

  useEffect(() => {
    if (!wanted || !app.ctx || !subs || !skips) return;
    let alive = true;
    (async () => {
      const [{ loadPaid }, { badgeCount }] = await Promise.all([import("@/lib/client/charges"), import("@/lib/domain/subscriptions")]);
      const today = todayLocal(nowDate());
      const r = await loadPaid(app.ctx!, await app.store.all(), today);
      // State is set after the awaited responses.
      if (alive && r.ok) setCount(badgeCount(subs, r.paid, skips, today));
    })();
    return () => {
      alive = false;
    };
  }, [wanted, app.ctx, app.store, subs, skips, app.rev, app.pending]);

  return (
    <TabBar
      current={usePathname()}
      badges={wanted && count > 0 ? { "/langganan": count } : {}}
      online={app.online}
      onOffline={() => toast("Pindah halaman butuh koneksi. Mencatat tetap bisa di layar ini.")}
    />
  );
}
