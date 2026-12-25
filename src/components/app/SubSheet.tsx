"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { SelectField } from "@/components/SelectField";
import { useToast } from "@/components/Toast";
import { saveSub } from "@/lib/client/charges";
import { nowDate } from "@/lib/client/clock";
import { activeFor, newCategoryId, sorted } from "@/lib/domain/categories";
import { MONTHS_LONG, todayLocal } from "@/lib/domain/dates";
import { parseDigits } from "@/lib/domain/money";
import { validateSub, validationText, type Subscription } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

const CYCLES = [
  { value: "monthly", label: "Tiap bulan" },
  { value: "yearly", label: "Tiap tahun" },
] as const;

/** Add, edit, or end a subscription. Changes go to the encrypted vault, so they need a connection. */
export function SubSheet({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const today = todayLocal(nowDate());
  const cats = app.vault?.categories ?? [];
  const options = activeFor(cats, "out");
  const [name, setName] = useState(sub?.name ?? "");
  const [amount, setAmount] = useState(sub ? String(sub.amt) : "");
  const [cycle, setCycle] = useState(sub?.cycle ?? "monthly");
  const [day, setDay] = useState(String(sub?.day ?? 1));
  const [month, setMonth] = useState(String(sub?.month ?? 1));
  const [start, setStart] = useState(sub?.start ?? today);
  const [until, setUntil] = useState(sub?.until ?? "");
  const [cat, setCat] = useState(sub?.cat ?? options[0]?.id ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(over?: { until: string }) {
    setError("");
    const r = validateSub(
      { id: sub?.id ?? newCategoryId(), name, amt: parseDigits(amount) ?? 0, cycle, day: Number(day), month: cycle === "yearly" ? Number(month) : undefined, start, until: over?.until ?? until, cat },
      app.vault?.subs.length ?? 0,
      !sub,
    );
    if (!r.ok) return setError(validationText(r.reason));
    if (!app.online) return setError("Butuh koneksi untuk menyimpan langganan. Coba lagi saat online ya.");
    setBusy(true);
    const out = await saveSub(app.changeVault, r.value, !sub);
    setBusy(false);
    if (out.ok) {
      toast(over ? "Langganan diakhiri." : "Langganan tersimpan.");
      return onClose();
    }
    setError(out.reason === "network" ? "Butuh koneksi untuk menyimpan langganan. Coba lagi saat online ya." : "Belum berhasil menyimpan. Coba lagi ya.");
  }

  return (
    <LazySheet open onClose={onClose} title={sub ? "Ubah langganan" : "Tambah langganan"}>
      <div className={styles.form}>
        <Field label="Nama" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <ChoiceChips label="Berulang" value={cycle} onChange={setCycle} options={CYCLES} />
        {cycle === "yearly" ? <SelectField label="Bulan tagihan" value={month} onChange={setMonth} options={MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: m }))} /> : null}
        <Field label="Tanggal tagihan (1–31)" type="number" inputMode="numeric" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} />
        <DateField label="Mulai" value={start} onChange={setStart} />
        <DateField label="Berakhir (boleh kosong)" value={until} min={start} optional placeholder="Tanpa batas" onChange={setUntil} />
        <SelectField label="Kategori" value={cat} onChange={setCat} options={sorted(cats).filter((c) => options.some((o) => o.id === c.id) || c.id === cat).map((c) => ({ value: c.id, label: c.name }))} />
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <div className={styles.row}>
          <Button onClick={() => save()} disabled={busy}>Simpan</Button>
          {sub ? <Button variant="secondary" disabled={busy} onClick={() => save({ until: today < start ? start : today })}>Akhiri langganan</Button> : null}
          <Button variant="ghost" onClick={onClose}>Batal</Button>
        </div>
      </div>
    </LazySheet>
  );
}
