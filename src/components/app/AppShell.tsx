"use client";

import type { ReactNode } from "react";
import { AppTabBar } from "@/components/AppTabBar";
import { ToastProvider } from "@/components/Toast";
import { AppProvider } from "./AppProvider";
import styles from "./app.module.css";

/** Signed-in frame: toasts, the account's keys and queue, and the tab bar. Each screen shows its own skeleton meanwhile. */
export function AppShell({ scan, children }: { scan?: boolean; children: ReactNode }) {
  return (
    <ToastProvider>
      <AppProvider scan={scan}>
        <div className={styles.shell}>{children}</div>
        <AppTabBar />
      </AppProvider>
    </ToastProvider>
  );
}
