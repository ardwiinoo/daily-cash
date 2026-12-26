"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { SelectField } from "@/components/SelectField";
import { dismiss } from "@/components/dismiss";
import { useToast } from "@/components/Toast";
import { useFormError } from "@/components/useFormError";
import { saveSub } from "@/lib/client/charges";
import { nowDate } from "@/lib/client/clock";
import { activeFor, newCategoryId, sorted } from "@/lib/domain/categories";
import { MONTHS_LONG, todayLocal } from "@/lib/domain/dates";
import { parseDigits } from "@/lib/domain/money";
import { hasEnded, validateSub, validationText, type PaidMap, type Subscription, type ValidationReason } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import { CategoryField } from "./CategoryField";
import { RemoveSub } from "./RemoveSub";

const ProjectionPreview = dynamic(() => import("./Projection").then((m) => m.ProjectionPreview), { ssr: false });

const CYCLES = [
  { value: "monthly", label: "Tiap bulan" },
  { value: "yearly", label: "Tiap tahun" },
] as const;

/** Add, edit, or end a subscription. Changes go to the encrypted vault, so they need a connection. */
export function SubSheet({ sub, paid, balance, onClose }: { sub: Subscription | null; paid: PaidMap; balance: number | null; onClose: () => void }) {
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
  const { ref: fields, ...err } = useFormError<Exclude<ValidationReason, "limit" | "duplicate_id">>();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const [id] = useState(() => sub?.id ?? newCategoryId());
  const check = (over?: { until: string }) =>
    validateSub(
      { id, name, amt: parseDigits(amount) ?? 0, cycle, day: Number(day), month: cycle === "yearly" ? Number(month) : undefined, start, until: over?.until ?? until, cat },
      app.vault?.subs.length ?? 0,
      !sub,
    );
  // The preview does not need a name yet.
  const now = validateSub({ id, name: name || "-", amt: parseDigits(amount) ?? 0, cycle, day: Number(day), month: cycle === "yearly" ? Number(month) : undefined, start, until, cat }, 0, false);
  const dirty = name !== (sub?.name ?? "") || amount !== (sub ? String(sub.amt) : "") || cycle !== (sub?.cycle ?? "monthly") || day !== String(sub?.day ?? 1) || month !== String(sub?.month ?? 1) || start !== (sub?.start ?? today) || until !== (sub?.until ?? "") || cat !== (sub?.cat ?? options[0]?.id ?? "");

  async function save(over?: { until: string }) {
    err.clear();
    const r = check(over);
    if (!r.ok) return err.fail(validationText(r.reason), r.reason === "limit" || r.reason === "duplicate_id" ? undefined : r.reason);
    if (!app.online) return err.fail("Butuh koneksi untuk menyimpan langganan. Coba lagi saat online ya.");
    setBusy(true);
    const out = await saveSub(app.changeVault, r.value, !sub);
    setBusy(false);
    if (out.ok) {
      toast(over ? "Langganan diakhiri." : "Langganan tersimpan.");
      return onClose();
    }
    err.fail(out.reason === "network" ? "Butuh koneksi untuk menyimpan langganan. Coba lagi saat online ya." : "Belum berhasil menyimpan. Coba lagi ya.");
  }
  /** Changing a field takes its message away. */
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    err.clear();
  };

  return (
    <>
    <LazySheet
      open
      onClose={onClose}
      dirty={dirty}
      title={sub ? "Ubah langganan" : "Tambah langganan"}
      actions={
        <>
          <Button onClick={() => save()} busy={busy}>Simpan</Button>
          <Button variant="ghost" onClick={dismiss}>Batal</Button>
        </>
      }
    >
      <div ref={fields} className={styles.form}>
        {err.general ? <p role="alert" className={styles.error}>{err.general}</p> : null}
        <Field label="Nama" value={name} maxLength={30} error={err.at("name")} onChange={(e) => edit(setName)(e.target.value)} autoComplete="off" />
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} error={err.at("amount")} onChange={(e) => edit(setAmount)(e.target.value)} />
        <ChoiceChips label="Berulang" value={cycle} onChange={setCycle} options={CYCLES} />
        {cycle === "yearly" ? <SelectField label="Bulan tagihan" value={month} onChange={setMonth} options={MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: m }))} /> : null}
        <Field label="Tanggal tagihan (1–31)" type="number" inputMode="numeric" min={1} max={31} value={day} error={err.at("day")} onChange={(e) => edit(setDay)(e.target.value)} />
        <CategoryField label="Kategori" value={cat} cats={cats} options={sorted(cats).filter((c) => options.some((o) => o.id === c.id) || c.id === cat)} onChange={edit(setCat)} />
        <DateField label="Mulai" value={start} error={err.at("start")} onChange={edit(setStart)} />
        <DateField label="Berakhir (boleh kosong)" value={until} min={start} optional placeholder="Tanpa batas" error={err.at("until")} onChange={edit(setUntil)} />
        {now.ok ? <ProjectionPreview sub={now.value} others={(app.vault?.subs ?? []).filter((x) => x.id !== id)} skips={app.vault?.skips ?? {}} paid={paid} today={today} balance={balance} /> : null}
        {sub ? (
          <div className={styles.col}>
            <p className={styles.muted}>Akhiri kalau kamu berhenti berlangganan dan ingin tetap melihatnya di daftar. Hapus kalau tidak perlu lagi. Pembayaran yang sudah tercatat tidak ikut hilang.</p>
            <div className={styles.row}>
              {hasEnded(sub, today) ? null : <Button variant="secondary" disabled={busy} onClick={() => save({ until: today < start ? start : today })}>Akhiri langganan</Button>}
              <Button variant="danger" disabled={busy} onClick={() => setAsking(true)}>Hapus</Button>
            </div>
          </div>
        ) : null}
      </div>
    </LazySheet>
    {sub && asking ? <RemoveSub sub={sub} onClose={() => setAsking(false)} onDone={onClose} /> : null}
    </>
  );
}
