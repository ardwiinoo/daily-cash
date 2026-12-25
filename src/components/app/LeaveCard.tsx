"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { signOut } from "@/lib/client/leave";
import { toSignIn } from "@/lib/client/navigate";
import { indexedDbQueueStore } from "@/lib/client/queue-store";
import styles from "./app.module.css";

/** The way out when this device cannot read the data. Entries that were never sent would be lost, so it asks first. */
export function LeaveCard() {
  const [waiting, setWaiting] = useState(0);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    await signOut().catch(() => undefined);
    toSignIn();
  }

  async function ask() {
    const n = await indexedDbQueueStore().all().then((q) => q.length, () => 0);
    if (n > 0) setWaiting(n);
    else await go();
  }

  if (waiting === 0) return <Button variant="secondary" busy={busy} onClick={ask}>Keluar</Button>;
  return (
    <div className={styles.col}>
      <p role="alert" className={styles.notice}>{waiting} catatan belum terkirim dan akan hilang kalau kamu keluar sekarang. Tetap keluar?</p>
      <div className={styles.row}>
        <Button onClick={() => setWaiting(0)}>Tidak jadi</Button>
        <Button variant="danger" busy={busy} onClick={go}>Tetap keluar</Button>
      </div>
    </div>
  );
}
