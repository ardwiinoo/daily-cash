"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { markPaid, undoPaid } from "@/lib/client/charges";
import { nowDate, nowIso, nowMs } from "@/lib/client/clock";
import { isAllowedDate, todayLocal } from "@/lib/domain/dates";
import { formatRupiah, parseDigits } from "@/lib/domain/money";
import type { Charge } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

/** Confirm the amount and date before a charge becomes a real expense. */
export function PaySheet({ charge, onClose }: { charge: Charge; onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const today = todayLocal(nowDate());
  const [amount, setAmount] = useState(String(charge.sub.amt));
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");

  async function save() {
    const amt = parseDigits(amount);
    if (!amt || amt <= 0) return setError("Isi nominal dengan angka lebih dari nol.");
    if (!isAllowedDate(date, today)) return setError("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.");
    if (!app.ctx || !app.vault) return;
    await markPaid(app.ctx, app.save, app.vault.categories, charge, amt, date, { ts: nowIso(), ms: nowMs() });
    onClose();
    toast("Ditandai dibayar.", { label: "Urungkan", onClick: () => void undoPaid(app.save, charge, nowMs()) });
  }

  return (
    <LazySheet open onClose={onClose} title={`Bayar ${charge.sub.name}`}>
      <div className={styles.form}>
        <p className={styles.muted}>Tagihan periode {charge.period}. Catatan pengeluaran baru dibuat setelah kamu menyimpan.</p>
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} hint={parseDigits(amount) ? `Rp ${formatRupiah(parseDigits(amount) ?? 0)}` : undefined} />
        <DateField label="Tanggal bayar" value={date} max={today} onChange={setDate} />
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <div className={styles.row}>
          <Button onClick={save}>Simpan</Button>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
        </div>
      </div>
    </LazySheet>
  );
}
