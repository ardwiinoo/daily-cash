"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Chip, type Tone } from "@/components/Chip";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { TabBar } from "@/components/TabBar";
import { ToastProvider, useToast } from "@/components/Toast";
import styles from "./gallery.module.css";

const TONES: Tone[] = ["mint", "mawar", "lavender", "mentega", "langit", "persik", "sage", "muda"];

function Inner() {
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const toast = useToast();
  return (
    <main className={styles.page}>
      <h1>Galeri komponen</h1>

      <section aria-labelledby="g-btn" className={styles.row}>
        <h2 id="g-btn">Tombol</h2>
        <Button>Simpan</Button>
        <Button variant="secondary">Batal</Button>
        <Button variant="ghost">Lewati</Button>
        <Button disabled>Tidak aktif</Button>
        <Button onClick={() => toast("Tersimpan. Santai saja.")}>Tampilkan toast</Button>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Buka sheet
        </Button>
      </section>

      <section aria-labelledby="g-chip" className={styles.row}>
        <h2 id="g-chip">Chip</h2>
        {TONES.map((t) => (
          <Chip key={t} tone={t}>
            {t}
          </Chip>
        ))}
        <Chip tone="langit" pressed={pressed} onClick={() => setPressed((p) => !p)}>
          Bisa ditekan
        </Chip>
      </section>

      <section aria-labelledby="g-field" className={styles.column}>
        <h2 id="g-field">Bidang isian</h2>
        <Field label="Nominal" hint="Dalam rupiah" inputMode="numeric" />
        <Field label="Catatan" error="Isi catatan dulu, ya." defaultValue="" />
      </section>

      <LazySheet open={open} onClose={() => setOpen(false)} title="Contoh sheet">
        <Field label="Nominal" inputMode="numeric" />
        <div className={styles.row}>
          <Button onClick={() => setOpen(false)}>Simpan</Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Tutup
          </Button>
        </div>
      </LazySheet>

      <TabBar current="/" />
    </main>
  );
}

export function Gallery() {
  return (
    <ToastProvider>
      <Inner />
    </ToastProvider>
  );
}
