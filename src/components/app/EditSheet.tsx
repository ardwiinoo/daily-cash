"use client";

import { nowDate, nowMs } from "@/lib/client/clock";
import { useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateField } from "@/components/DateField";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { dismiss } from "@/components/dismiss";
import { useToast } from "@/components/Toast";
import { useFormError } from "@/components/useFormError";
import { sealEntry } from "@/lib/client/entries";
import { activeFor } from "@/lib/domain/categories";
import { isAllowedDate, todayLocal } from "@/lib/domain/dates";
import { parseDigits } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import { CategoryField } from "./CategoryField";
import { typed } from "./money";
import { type Readable, RemoveEntry } from "./RemoveEntry";

const TYPES = [
  { value: "out", label: "Keluar", tone: "mawar" },
  { value: "in", label: "Masuk", tone: "mint" },
] as const;

/** Edit or delete one entry. Both go through the offline queue like a new entry. */
export function EditSheet({ entry, onClose }: { entry: Readable; onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const c = entry.content;
  const [amount, setAmount] = useState(String(c.amt));
  const [type, setType] = useState(c.type);
  const [catId, setCatId] = useState(c.cat);
  const [date, setDate] = useState(entry.occurredOn);
  const [note, setNote] = useState(c.note);
  const { ref: fields, ...err } = useFormError<"amount" | "date">();
  const [asking, setAsking] = useState(false);
  const today = todayLocal(nowDate());
  const all = app.vault?.categories ?? [];
  const options = activeFor(all, type);
  // An archived category stays selectable for the entry that already uses it.
  const shown = options.some((o) => o.id === catId) ? options : [...options, ...all.filter((x) => x.id === catId)];

  async function write(next: { amt: number; type: "in" | "out"; cat: string; note: string; ts: string; sub?: { id: string; period: string } }, occurredOn: string) {
    if (!app.ctx) return;
    await app.save(await sealEntry(app.ctx, entry.id, occurredOn, next, false, nowMs()));
  }

  async function save() {
    err.clear();
    const amt = parseDigits(amount);
    if (!amt || amt <= 0) return err.fail("Isi nominal dengan angka lebih dari nol.", "amount");
    if (!isAllowedDate(date, today)) return err.fail("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.", "date");
    await write({ ...c, amt, type, cat: catId || shown[0]?.id || c.cat, note: note.trim() }, date);
    toast("Perubahan tersimpan.");
    onClose();
  }

  const dirty = amount !== String(c.amt) || type !== c.type || catId !== c.cat || date !== entry.occurredOn || note !== c.note;

  return (
    <>
    <LazySheet
      open
      onClose={onClose}
      dirty={dirty}
      title="Ubah catatan"
      actions={
        <>
          <Button onClick={save}>Simpan</Button>
          <Button variant="danger" onClick={() => setAsking(true)}>Hapus</Button>
          <Button variant="ghost" onClick={dismiss}>Batal</Button>
        </>
      }
    >
      <div ref={fields} className={styles.form}>
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} error={err.at("amount")} onChange={(e) => { setAmount(e.target.value); err.clear(); }} hint={parseDigits(amount) ? typed(parseDigits(amount) ?? 0) : undefined} />
        <ChoiceChips label="Jenis catatan" hideLabel value={type} onChange={setType} options={TYPES} />
        <CategoryField label="Kategori" value={catId} cats={all} options={shown} onChange={setCatId} />
        <DateField label="Tanggal" value={date} max={today} error={err.at("date")} onChange={(d) => { setDate(d); err.clear(); }} />
        <Field label="Catatan (boleh kosong)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
      </div>
    </LazySheet>
    {asking ? <RemoveEntry entry={entry} onClose={() => setAsking(false)} onDone={onClose} /> : null}
    </>
  );
}
