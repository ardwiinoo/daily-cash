"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { ICONS, PASTELS, type Category, type CategoryType, type PastelName } from "@/lib/domain/categories";
import { addCategory, validateName, validateStyle } from "@/lib/domain/categories-edit";
import { useData } from "@/lib/data/store";

const COLOR_LABEL: Record<PastelName, string> = {
  mint: "Mint", rose: "Mawar", lavender: "Lavender", butter: "Mentega", sky: "Langit", peach: "Persik", sage: "Sage", pink: "Muda",
};

/** Form tambah atau ubah kategori (nama, warna, ikon). */
export default function CategoryForm({ tipe, existing, onDone }: { tipe: CategoryType; existing?: Category; onDone: (created?: Category) => void }) {
  const d = useData();
  const [nama, setNama] = useState(existing?.nama ?? "");
  const [warna, setWarna] = useState<PastelName>(existing?.warna ?? "lavender");
  const [ikon, setIkon] = useState<string>(existing?.ikon ?? ICONS[0]);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateName(d.categories, tipe, nama, existing?.id) ?? validateStyle(warna, ikon);
    if (err) {
      setError(err);
      return;
    }
    if (existing) {
      const trimmed = nama.trim();
      await d.updateVault((v) => ({ ...v, categories: v.categories.map((c) => (c.id === existing.id ? { ...c, nama: trimmed, warna, ikon } : c)) }));
      onDone();
      return;
    }
    const next = addCategory(d.categories, { nama, tipe, warna, ikon });
    const created = next[next.length - 1];
    await d.updateVault((v) =>
      v.categories.some((c) => c.id === created.id)
        ? v
        : { ...v, categories: [...v.categories, { ...created, urutan: Math.max(-1, ...v.categories.filter((c) => c.tipe === tipe).map((c) => c.urutan)) + 1 }] },
    );
    onDone(created);
  }

  return (
    <form onSubmit={submit} className="dc-stack" autoComplete="off">
      <label className="dc-field">
        <span className="dc-label">Nama (maksimal 20 karakter)</span>
        <input className="dc-input dc-input-plain" value={nama} onChange={(e) => setNama(e.target.value)} maxLength={40} data-testid="cat-name" />
      </label>
      <div className="dc-field">
        <span className="dc-label">Warna</span>
        <div className="dc-swatches" role="group" aria-label="Warna">
          {PASTELS.map((p) => (
            <button key={p} type="button" className="dc-swatch" data-color={p} aria-pressed={warna === p} onClick={() => setWarna(p)}>
              {COLOR_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      <div className="dc-field">
        <span className="dc-label">Ikon</span>
        <div className="dc-icons" role="group" aria-label="Ikon">
          {ICONS.map((i) => (
            <button key={i} type="button" className="dc-icon-btn" aria-pressed={ikon === i} aria-label={`Ikon ${i}`} onClick={() => setIkon(i)}>
              {i}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p className="dc-error" role="alert">
          {error}
        </p>
      )}
      <div className="dc-row">
        <Button variant="secondary" onClick={() => onDone()}>
          Batal
        </Button>
        <Button type="submit" data-testid="cat-save">
          Simpan
        </Button>
      </div>
    </form>
  );
}
