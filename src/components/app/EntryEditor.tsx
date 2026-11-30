"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { activeCategories, categoryById, type Category, type CategoryType } from "@/lib/domain/categories";
import { isFuture, todayLocal } from "@/lib/domain/dates";
import type { Entry } from "@/lib/domain/history";
import { formatRupiah, parseAmount } from "@/lib/domain/money";
import { NOTE_MAX, useData } from "@/lib/data/store";
import CategoryChips from "./CategoryChips";

/** Sheet ubah/hapus catatan. Dipakai di Catat ("Hari ini") dan Riwayat. Tanpa window.confirm. */
export default function EntryEditor({ entryId, onClose }: { entryId: string | null; onClose: () => void }) {
  const d = useData();
  const entry = entryId ? d.findEntry(entryId) : undefined;
  return (
    <Sheet open={!!entryId} onClose={onClose} title="Ubah catatan">
      {entry && <EditorBody key={entry.id} entry={entry} onClose={onClose} />}
    </Sheet>
  );
}

function EditorBody({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const d = useData();
  const { toast } = useToast();
  const [type, setType] = useState<"in" | "out">(entry.type);
  const [amount, setAmount] = useState(entry.amt);
  const [date, setDate] = useState(entry.occurredOn);
  const [cat, setCat] = useState(entry.cat);
  const [note, setNote] = useState(entry.note);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const tipe: CategoryType = type;
  const options: Category[] = activeCategories(d.categories, tipe);
  const current = categoryById(d.categories, cat);
  // kategori yang sudah diarsipkan tetap tampil bila itu milik catatan ini
  const shown = current && current.tipe === tipe && current.arsip ? [...options, current] : options;

  function switchType(t: "in" | "out") {
    setType(t);
    const first = activeCategories(d.categories, t)[0];
    if (categoryById(d.categories, cat)?.tipe !== t && first) setCat(first.id);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) return setError("Nominal harus lebih dari 0.");
    if (isFuture(date)) return setError("Tanggal tidak boleh di masa depan.");
    try {
      await d.saveEntry({ id: entry.id, occurredOn: date, amt: amount, type, cat, note, ts: entry.ts });
      toast({ message: "Perubahan disimpan" });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    }
  }

  async function remove() {
    const gone = await d.removeEntry(entry.id);
    onClose();
    toast({
      message: `Dihapus: ${formatRupiah(entry.amt)}`,
      actionLabel: "Urungkan",
      onAction: () => {
        if (gone) void d.saveEntry({ id: gone.id, occurredOn: gone.occurredOn, amt: gone.amt, type: gone.type, cat: gone.cat, note: gone.note, ts: gone.ts });
      },
    });
  }

  if (confirming) {
    return (
      <div className="dc-stack" data-testid="delete-confirm">
        <p>
          Hapus catatan {formatRupiah(entry.amt)} ini? Anda masih bisa mengurungkannya selama beberapa detik.
        </p>
        <div className="dc-row">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Batal
          </Button>
          <Button variant="danger" onClick={remove} data-testid="delete-confirm-yes">
            Ya, hapus
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="dc-stack" autoComplete="off">
      <div className="dc-seg" role="group" aria-label="Jenis">
        <button type="button" data-kind="out" aria-pressed={type === "out"} onClick={() => switchType("out")}>
          Pengeluaran
        </button>
        <button type="button" data-kind="in" aria-pressed={type === "in"} onClick={() => switchType("in")}>
          Pemasukan
        </button>
      </div>
      <label className="dc-field">
        <span className="dc-label">Nominal (Rp)</span>
        <input
          className="dc-input dc-input-plain"
          inputMode="numeric"
          value={amount ? amount.toLocaleString("id-ID") : ""}
          onChange={(e) => setAmount(parseAmount(e.target.value))}
          data-testid="edit-amount"
        />
      </label>
      <label className="dc-field">
        <span className="dc-label">Tanggal</span>
        <input className="dc-input dc-input-plain" type="date" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} data-testid="edit-date" />
      </label>
      <div className="dc-field">
        <span className="dc-label">Kategori</span>
        <CategoryChips categories={shown} tipe={tipe} selectedId={cat} onSelect={(c) => setCat(c.id)} />
      </div>
      <label className="dc-field">
        <span className="dc-label">Catatan</span>
        <input className="dc-input dc-input-plain" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} data-testid="edit-note" />
      </label>
      {error && (
        <p className="dc-error" role="alert">
          {error}
        </p>
      )}
      <div className="dc-between">
        <Button variant="danger" onClick={() => setConfirming(true)} data-testid="edit-delete">
          Hapus
        </Button>
        <div className="dc-row">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" data-testid="edit-save">
            Simpan
          </Button>
        </div>
      </div>
    </form>
  );
}
