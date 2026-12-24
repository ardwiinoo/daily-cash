"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { AppTabBar } from "@/components/AppTabBar";
import { ToastProvider } from "@/components/Toast";
import { AppProvider, useApp } from "./AppProvider";
import styles from "./app.module.css";

function Gate({ children }: { children: ReactNode }) {
  const app = useApp();
  if (app.status === "loading")
    return (
      <main className={styles.page}>
        <p role="status" className={styles.muted}>Sebentar ya, lagi menyiapkan…</p>
      </main>
    );
  if (app.status === "stuck")
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Belum bisa dibuka</h1>
        <p className={styles.muted}>{app.problem}</p>
        <Button onClick={() => window.location.reload()}>Muat ulang</Button>
      </main>
    );
  return <>{children}</>;
}

/** Signed-in frame: toasts, the account's keys and queue, and the tab bar. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AppProvider>
        <div className={styles.shell}>
          <Gate>{children}</Gate>
        </div>
        <AppTabBar />
      </AppProvider>
    </ToastProvider>
  );
}
