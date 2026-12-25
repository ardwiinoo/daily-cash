"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { addCategory, archiveCategory, moveCategory, newCategoryId, reasonText, renameCategory, restoreCategory, sorted, type Category, type CategoryType } from "@/lib/domain/categories";
import type { VaultContent } from "@/lib/domain/vault-model";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

const TYPES = [
  { value: "out", label: "Pengeluaran" },
  { value: "in", label: "Pemasukan" },
  { value: "both", label: "Keduanya" },
] as const;

type Op = (list: Category[]) => ReturnType<typeof addCategory>;

const TYPE_LABEL: Record<CategoryType, string> = { out: "Pengeluaran", in: "Pemasukan", both: "Keduanya" };

/** Add, rename, archive, restore and reorder categories. These edits go to the vault, so they need a connection. */
export function CategorySheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<CategoryType>("out");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const cats = sorted(app.vault?.categories ?? []);

  async function apply(op: Op, done?: () => void) {
    setError("");
    if (!app.online) {
      setError("Butuh koneksi untuk mengubah kategori. Coba lagi saat online ya.");
      return;
    }
    setBusy(true);
    const r = await app.changeVault((v: VaultContent) => {
      const out = op(v.categories);
      return out.ok ? { ok: true, value: { ...v, categories: out.value } } : { ok: false, reason: out.reason };
    });
    setBusy(false);
    if (r.ok) return done?.();
    if (r.reason === "refused") setError(reasonText(r.detail as Parameters<typeof reasonText>[0]));
    else if (r.reason === "network") setError("Butuh koneksi untuk mengubah kategori. Coba lagi saat online ya.");
    else toast("Belum berhasil. Coba lagi ya.");
  }

  return (
    <LazySheet open onClose={onClose} title="Kategori">
      <div className={styles.sections}>
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <ul className={styles.card} aria-label="Daftar kategori">
          {cats.map((c) => (
            <li key={c.id} className={styles.catrow}>
              {editing === c.id ? (
                <>
                  <div className={styles.grow}>
                    <Field label={`Nama baru untuk ${c.name}`} value={draft} maxLength={20} onChange={(e) => setDraft(e.target.value)} />
                  </div>
                  <Button disabled={busy} onClick={() => apply((l) => renameCategory(l, c.id, draft), () => setEditing(null))}>Simpan</Button>
                  <Button variant="ghost" className={styles.tight} onClick={() => setEditing(null)}>Batal</Button>
                </>
              ) : (
                <>
                  <span className={styles.grow}>
                    <span className={styles.entryText}><span>{c.name}</span> <span className={styles.entryNote}>{TYPE_LABEL[c.type]}{c.archived ? " · diarsipkan" : ""}</span></span>
                  </span>
                  {c.archived ? (
                    <Button variant="ghost" className={styles.tight} disabled={busy} onClick={() => apply((l) => restoreCategory(l, c.id))}>Pulihkan</Button>
                  ) : (
                    <>
                      <Button variant="ghost" className={styles.tight} aria-label={`Naikkan ${c.name}`} disabled={busy} onClick={() => apply((l) => moveCategory(l, c.id, "up"))}>↑</Button>
                      <Button variant="ghost" className={styles.tight} aria-label={`Turunkan ${c.name}`} disabled={busy} onClick={() => apply((l) => moveCategory(l, c.id, "down"))}>↓</Button>
                      <Button variant="ghost" className={styles.tight} aria-label={`Ubah nama ${c.name}`} onClick={() => { setEditing(c.id); setDraft(c.name); }}>Ubah</Button>
                      <Button variant="ghost" className={styles.tight} aria-label={`Arsipkan ${c.name}`} disabled={busy} onClick={() => apply((l) => archiveCategory(l, c.id))}>Arsipkan</Button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void apply((l) => addCategory(l, { name, type }, newCategoryId()), () => setName(""));
          }}
        >
          <Field label="Kategori baru" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <ChoiceChips label="Untuk" value={type} onChange={setType} options={TYPES} />
          <div className={styles.row}>
            <Button type="submit" disabled={busy}>Tambah</Button>
            <Button variant="secondary" onClick={onClose}>Selesai</Button>
          </div>
        </form>
      </div>
    </LazySheet>
  );
}
