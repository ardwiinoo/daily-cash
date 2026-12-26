"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { dismiss } from "@/components/dismiss";
import { useToast } from "@/components/Toast";
import { useFormError } from "@/components/useFormError";
import { markPaid, undoPaid } from "@/lib/client/charges";
import { nowDate, nowIso, nowMs } from "@/lib/client/clock";
import { isAllowedDate, todayLocal } from "@/lib/domain/dates";
import { parseDigits } from "@/lib/domain/money";
import type { Charge } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import { typed } from "./money";

/** Confirm the amount and date before a charge becomes a real expense. */
export function PaySheet({ charge, onClose }: { charge: Charge; onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const today = todayLocal(nowDate());
  const [amount, setAmount] = useState(String(charge.sub.amt));
  const [date, setDate] = useState(today);
  const { ref: fields, ...err } = useFormError<"amount" | "date">();

  async function save() {
    const amt = parseDigits(amount);
    if (!amt || amt <= 0) return err.fail("Isi nominal dengan angka lebih dari nol.", "amount");
    if (!isAllowedDate(date, today)) return err.fail("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.", "date");
    if (!app.ctx || !app.vault) return;
    await markPaid(app.ctx, app.save, app.vault.categories, charge, amt, date, { ts: nowIso(), ms: nowMs() });
    onClose();
    toast("Ditandai dibayar.", { label: "Urungkan", onClick: () => void undoPaid(app.save, charge, nowMs()) });
  }

  return (
    <LazySheet
      open
      onClose={onClose}
      dirty={amount !== String(charge.sub.amt) || date !== today}
      title={`Bayar ${charge.sub.name}`}
      actions={
        <>
          <Button onClick={save}>Simpan</Button>
          <Button variant="ghost" onClick={dismiss}>Batal</Button>
        </>
      }
    >
      <div ref={fields} className={styles.form}>
        <p className={styles.muted}>Tagihan periode {charge.period}. Catatan pengeluaran baru dibuat setelah kamu menyimpan.</p>
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} error={err.at("amount")} onChange={(e) => { setAmount(e.target.value); err.clear(); }} hint={parseDigits(amount) ? typed(parseDigits(amount) ?? 0) : undefined} />
        <DateField label="Tanggal bayar" value={date} max={today} error={err.at("date")} onChange={(d) => { setDate(d); err.clear(); }} />
      </div>
    </LazySheet>
  );
}
