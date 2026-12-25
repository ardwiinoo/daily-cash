"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { within } from "@/lib/client/within";
import { CODE_NOT_LOADED, START_LIMIT_MS, useApp } from "./AppProvider";
import type { ScreenSource } from "./screen-source";
import styles from "./app.module.css";

const LeaveCard = dynamic(() => import("./LeaveCard").then((m) => m.LeaveCard), { ssr: false });

/** Shows the server-rendered skeleton until the app has started and the screen's code is here. */
export function Screen({ source, skeleton }: { source: ScreenSource; skeleton: ReactNode }) {
  const app = useApp();
  const [Body, setBody] = useState<ComponentType | null>(source.now);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    within(source.load(), START_LIMIT_MS).then(
      (C) => alive && setBody(() => C),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [source]);

  if (app.status === "stuck" || failed)
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Belum bisa dibuka</h1>
        <p className={styles.muted}>{app.problem || CODE_NOT_LOADED}</p>
        {/* A full reload: a failed code download is remembered by the page and would fail again. */}
        <Button onClick={() => window.location.reload()}>Coba lagi</Button>
        {app.wrongKey ? <LeaveCard /> : null}
        <p className={styles.muted}>Kode: {app.code || "kode"}</p>
      </main>
    );
  return app.status === "ready" && Body ? <Body /> : skeleton;
}
