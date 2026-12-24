"use client";

import dynamic from "next/dynamic";
import styles from "./app.module.css";

const Body = dynamic(() => import("./LanggananBody").then((m) => m.LanggananBody), {
  ssr: false,
  loading: () => (
    <main className={styles.page}>
      <h1 className={styles.title}>Langganan</h1>
    </main>
  ),
});

/** The page body loads after the first paint, which keeps this route's initial JavaScript small. */
export function LanggananScreen() {
  return <Body />;
}
