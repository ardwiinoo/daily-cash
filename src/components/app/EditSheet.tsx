"use client";

import { nowDate, nowMs } from "@/lib/client/clock";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { sealEntry } from "@/lib/client/entries";
import { activeFor, categoryName } from "@/lib/domain/categories";
import { isAllowedDate, todayLocal } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import { formatRupiah, parseDigits } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

type Readable = EntryView & { content: NonNullable<EntryView["content"]> };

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
  const [error, setError] = useState("");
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
    setError("");
    const amt = parseDigits(amount);
    if (!amt || amt <= 0) return setError("Isi nominal dengan angka lebih dari nol.");
    if (!isAllowedDate(date, today)) return setError("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.");
    await write({ ...c, amt, type, cat: catId || shown[0]?.id || c.cat, note: note.trim() }, date);
    toast("Perubahan tersimpan.");
    onClose();
  }

  async function remove() {
    if (!app.ctx) return;
    await app.save({ id: entry.id, kind: "delete", ts: nowMs() });
    onClose();
    toast("Catatan dihapus.", { label: "Urungkan", onClick: () => void write(c, entry.occurredOn) });
  }

  return (
    <LazySheet open onClose={onClose} title="Ubah catatan">
      <div className={styles.col}>
        <Field label="Nominal (Rp)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} hint={parseDigits(amount) ? `Rp ${formatRupiah(parseDigits(amount) ?? 0)}` : undefined} />
        <div className={styles.row} role="group" aria-label="Jenis catatan">
          <Chip tone="mawar" pressed={type === "out"} onClick={() => setType("out")}>Keluar</Chip>
          <Chip tone="mint" pressed={type === "in"} onClick={() => setType("in")}>Masuk</Chip>
        </div>
        <label className={styles.label} htmlFor="edit-cat">Kategori</label>
        <select id="edit-cat" className={styles.select} value={catId} onChange={(e) => setCatId(e.target.value)}>
          {shown.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
          {shown.some((o) => o.id === catId) ? null : <option value={catId}>{categoryName(all, catId)}</option>}
        </select>
        <Field label="Tanggal" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        <Field label="Catatan (boleh kosong)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <div className={styles.row}>
          <Button onClick={save}>Simpan</Button>
          <Button variant="secondary" onClick={remove}>Hapus</Button>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
        </div>
      </div>
    </LazySheet>
  );
}
