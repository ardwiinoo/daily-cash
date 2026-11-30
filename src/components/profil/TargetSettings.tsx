"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { activeCategories } from "@/lib/domain/categories";
import { MAX_AMOUNT, formatRupiah, parseAmount } from "@/lib/domain/money";

const show = (n: number | undefined) => (n && n > 0 ? n.toLocaleString("id-ID") : "");

/** Target pengeluaran bulanan (satu angka) dan target opsional per kategori (PRD 8.6). Tersimpan terenkripsi di vault. */
export default function TargetSettings() {
  const d = useData();
  const { toast } = useToast();
  const [total, setTotal] = useState(show(d.vault.target));
  const [perCat, setPerCat] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(d.vault.catTargets).map(([k, v]) => [k, show(v)])));
  const [error, setError] = useState<string | null>(null);
  const cats = activeCategories(d.categories, "out");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = parseAmount(total);
    const ct: Record<string, number> = {};
    for (const c of cats) {
      const n = parseAmount(perCat[c.id] ?? "");
      if (n > 0) ct[c.id] = n;
    }
    if (t >= MAX_AMOUNT || Object.values(ct).some((n) => n >= MAX_AMOUNT)) return setError("Angka terlalu besar.");
    setError(null);
    // kategori yang diarsipkan tetap mempertahankan targetnya; hanya kategori yang tampil yang diubah
    await d.updateVault((v) => {
      const kept = Object.fromEntries(Object.entries(v.catTargets).filter(([id]) => !cats.some((c) => c.id === id)));
      return { ...v, target: t, catTargets: { ...kept, ...ct } };
    });
    toast({ message: t > 0 ? `Target disimpan: ${formatRupiah(t)} per bulan` : "Target dihapus" });
  }

  return (
    <Card>
      <form onSubmit={save} className="dc-stack" autoComplete="off" id="target">
        <label className="dc-field">
          <span className="dc-label">Target pengeluaran per bulan (Rp)</span>
          <input
            className="dc-input dc-input-plain"
            inputMode="numeric"
            value={total}
            onChange={(e) => setTotal(show(parseAmount(e.target.value)))}
            placeholder="kosong = tanpa target"
            data-testid="target-input"
          />
        </label>
        <p className="dc-subtitle">Berlaku setiap bulan sampai Anda mengubahnya. Peringatan lembut muncul di aplikasi saat pengeluaran mencapai 80% dan 100%.</p>
        <details>
          <summary className="dc-subtitle">Target per kategori (opsional)</summary>
          <div className="dc-stack">
            {cats.map((c) => (
              <label key={c.id} className="dc-field">
                <span className="dc-label">
                  {c.ikon} {c.nama}
                </span>
                <input
                  className="dc-input dc-input-plain"
                  inputMode="numeric"
                  value={perCat[c.id] ?? ""}
                  onChange={(e) => setPerCat((p) => ({ ...p, [c.id]: show(parseAmount(e.target.value)) }))}
                  data-testid={`cat-target-input-${c.id}`}
                />
              </label>
            ))}
          </div>
        </details>
        {error && (
          <p className="dc-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" data-testid="target-save">
          Simpan target
        </Button>
      </form>
    </Card>
  );
}
