"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { dismiss } from "@/components/dismiss";
import { useToast } from "@/components/Toast";
import { useFormError } from "@/components/useFormError";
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
  const { ref: fields, ...err } = useFormError<string>();
  const [busy, setBusy] = useState(false);

  const read = (text: string): number | null => (text.trim() === "" ? 0 : parseDigits(text));

  async function save() {
    err.clear();
    const t = read(total);
    if (t === null || t > MAX_AMOUNT) return err.fail("Target bulanan harus berupa angka.", "total");
    const catTargets: Record<string, number> = {};
    for (const [id, text] of Object.entries(per)) {
      const n = read(text);
      if (n === null) return err.fail("Target kategori harus berupa angka.", id);
      if (n > 0) catTargets[id] = n;
    }
    if (!app.online) return err.fail("Butuh koneksi untuk menyimpan target. Coba lagi saat online ya.");
    setBusy(true);
    const r = await saveTargets(app.changeVault, { target: t, catTargets });
    setBusy(false);
    if (r.ok) {
      toast("Target tersimpan.");
      return onClose();
    }
    err.fail(r.reason === "network" ? "Butuh koneksi untuk menyimpan target. Coba lagi saat online ya." : "Belum berhasil menyimpan. Coba lagi ya.");
  }

  const first = Object.fromEntries(Object.entries(v?.catTargets ?? {}).map(([id, n]) => [id, String(n)]));
  const dirty = total !== (v?.target ? String(v.target) : "") || cats.some((c) => (per[c.id] ?? "") !== (first[c.id] ?? ""));

  return (
    <LazySheet
      open
      onClose={onClose}
      dirty={dirty}
      title="Atur target"
      actions={
        <>
          <Button onClick={save} busy={busy}>Simpan</Button>
          <Button variant="ghost" onClick={dismiss}>Batal</Button>
        </>
      }
    >
      <div ref={fields} className={styles.form}>
        <p className={styles.muted}>Target berlaku untuk setiap bulan. Kosongkan kolom untuk tanpa target.</p>
        {err.general ? <p role="alert" className={styles.error}>{err.general}</p> : null}
        <Field label="Target bulanan (Rp)" inputMode="numeric" value={total} error={err.at("total")} onChange={(e) => { setTotal(e.target.value); err.clear(); }} />
        {cats.map((c) => (
          <Field key={c.id} label={`Target ${c.name} (Rp)`} inputMode="numeric" value={per[c.id] ?? ""} error={err.at(c.id)} onChange={(e) => { setPer((p) => ({ ...p, [c.id]: e.target.value })); err.clear(); }} />
        ))}
      </div>
    </LazySheet>
  );
}
