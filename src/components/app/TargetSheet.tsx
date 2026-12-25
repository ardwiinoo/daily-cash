"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { saveTargets } from "@/lib/client/summary-data";
import { activeFor } from "@/lib/domain/categories";
import { MAX_AMOUNT, parseDigits } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

/** Monthly target and optional per-category targets. They live in the vault, so saving needs a connection. */
export function TargetSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const v = app.vault;
  const cats = activeFor(v?.categories ?? [], "out");
  const [total, setTotal] = useState(v?.target ? String(v.target) : "");
  const [per, setPer] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(v?.catTargets ?? {}).map(([id, n]) => [id, String(n)])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const read = (text: string): number | null => (text.trim() === "" ? 0 : parseDigits(text));

  async function save() {
    setError("");
    const t = read(total);
    if (t === null || t > MAX_AMOUNT) return setError("Target bulanan harus berupa angka.");
    const catTargets: Record<string, number> = {};
    for (const [id, text] of Object.entries(per)) {
      const n = read(text);
      if (n === null) return setError("Target kategori harus berupa angka.");
      if (n > 0) catTargets[id] = n;
    }
    if (!app.online) return setError("Butuh koneksi untuk menyimpan target. Coba lagi saat online ya.");
    setBusy(true);
    const r = await saveTargets(app.changeVault, { target: t, catTargets });
    setBusy(false);
    if (r.ok) {
      toast("Target tersimpan.");
      return onClose();
    }
    setError(r.reason === "network" ? "Butuh koneksi untuk menyimpan target. Coba lagi saat online ya." : "Belum berhasil menyimpan. Coba lagi ya.");
  }

  return (
    <LazySheet open onClose={onClose} title="Atur target">
      <div className={styles.form}>
        <p className={styles.muted}>Target berlaku untuk setiap bulan. Kosongkan kolom untuk tanpa target.</p>
        <Field label="Target bulanan (Rp)" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} />
        {cats.map((c) => (
          <Field key={c.id} label={`Target ${c.name} (Rp)`} inputMode="numeric" value={per[c.id] ?? ""} onChange={(e) => setPer((p) => ({ ...p, [c.id]: e.target.value }))} />
        ))}
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <div className={styles.row}>
          <Button onClick={save} disabled={busy}>Simpan</Button>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
        </div>
      </div>
    </LazySheet>
  );
}
