"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { dismiss } from "@/components/dismiss";
import { LazySheet } from "@/components/LazySheet";
import styles from "./app.module.css";

/** A second tap that was meant for the button below must not answer the question. */
const PAUSE_MS = 400;

type Props = {
  title: string;
  /** What is deleted and what stays. */
  children: ReactNode;
  /** Deletes. A returned text says why it did not work, and the question stays. */
  onYes: () => Promise<string | void>;
  onClose: () => void;
};

/** Asked before anything is deleted. The focus starts on the answer that keeps everything. */
export function DeleteQuestion({ title, children, onYes, onClose }: Props) {
  const id = useId();
  const [error, setError] = useState("");
  return (
    <LazySheet
      open
      onClose={onClose}
      title={title}
      actions={
        <>
          <Yes onYes={() => onYes().then((problem) => setError(problem ?? ""))} />
          <Button variant="secondary" data-first aria-describedby={id} onClick={dismiss}>Tidak jadi</Button>
        </>
      }
    >
      <div id={id} className={styles.col}>{children}</div>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    </LazySheet>
  );
}

function Yes({ onYes }: { onYes: () => Promise<void> }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), PAUSE_MS);
    return () => clearTimeout(t);
  }, []);
  return <Button variant="danger" disabled={!ready} busy={busy} onClick={() => { setBusy(true); void onYes().finally(() => setBusy(false)); }}>Hapus</Button>;
}
