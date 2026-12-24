"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { saveSub } from "@/lib/client/charges";
import { nowDate } from "@/lib/client/clock";
import { activeFor, newCategoryId, sorted } from "@/lib/domain/categories";
import { todayLocal } from "@/lib/domain/dates";
import { parseDigits } from "@/lib/domain/money";
import { validateSub, validationText, type Subscription } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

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
      <div className={styles.col}>
        <Field label="Nama" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <label className={styles.label} htmlFor="sub-cycle">Berulang</label>
        <select id="sub-cycle" className={styles.select} value={cycle} onChange={(e) => setCycle(e.target.value as "monthly" | "yearly")}>
          <option value="monthly">Tiap bulan</option>
          <option value="yearly">Tiap tahun</option>
        </select>
        {cycle === "yearly" ? (
          <>
            <label className={styles.label} htmlFor="sub-month">Bulan tagihan</label>
            <select id="sub-month" className={styles.select} value={month} onChange={(e) => setMonth(e.target.value)}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </>
        ) : null}
        <Field label="Tanggal tagihan (1–31)" type="number" inputMode="numeric" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} />
        <Field label="Mulai" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        <Field label="Berakhir (boleh kosong)" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        <label className={styles.label} htmlFor="sub-cat">Kategori</label>
        <select id="sub-cat" className={styles.select} value={cat} onChange={(e) => setCat(e.target.value)}>
          {sorted(cats)
            .filter((c) => options.some((o) => o.id === c.id) || c.id === cat)
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
        </select>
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
