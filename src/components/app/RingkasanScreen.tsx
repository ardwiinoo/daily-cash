"use client";

import dynamic from "next/dynamic";
import styles from "./app.module.css";

const Body = dynamic(() => import("./RingkasanBody").then((m) => m.RingkasanBody), {
  ssr: false,
  loading: () => (
    <main className={styles.page}>
      <h1 className={styles.title}>Ringkasan</h1>
    </main>
  ),
});

/** The body (charts, figures) loads after the first paint, which keeps this route's initial JavaScript small. */
export function RingkasanScreen() {
  return <Body />;
}
