"use client";

import Link from "next/link";
import { useState } from "react";
import { CategoryForm } from "@/components/app/CategoryChips";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { categoriesOfType, isProtected, moveCategory, removeCategory, setArchived, type Category, type CategoryType } from "@/lib/domain/categories";

export default function KategoriPage() {
  const d = useData();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete(c: Category) {
    setBusy(true);
    try {
      const all = await d.fetchAll(); // pemakaian hanya bisa diketahui di perangkat (data terenkripsi)
      const inUse = all.some((e) => e.cat === c.id);
      const { result } = removeCategory(d.categories, c.id, inUse);
      await d.updateVault((v) => ({ ...v, categories: removeCategory(v.categories, c.id, inUse).list }));
      toast({ message: result === "archived" ? `"${c.nama}" dipakai oleh catatan lama, jadi diarsipkan (bukan dihapus).` : `"${c.nama}" dihapus.` });
    } catch (e) {
      toast({ message: e instanceof Error ? e.message : "Gagal menghapus." });
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  const section = (tipe: CategoryType, title: string) => {
    const list = categoriesOfType(d.categories, tipe);
    return (
      <section className="dc-stack" aria-label={title}>
        <h2 className="dc-subtitle">{title}</h2>
        <div className="dc-rows">
          {list.map((c, i) => (
            <Card key={c.id}>
              <div className="dc-stack" data-testid={`catrow-${c.id}`}>
                <div className="dc-between">
                  <span className="dc-row">
                    <span className="dc-dot" data-color={c.warna} aria-hidden="true">
                      {c.ikon}
                    </span>
                    <strong>{c.nama}</strong>
                    {c.arsip && <span className="dc-label">(arsip)</span>}
                  </span>
                </div>
                <div className="dc-row">
                  <Button variant="secondary" disabled={i === 0} aria-label={`Naikkan ${c.nama}`} onClick={() => void d.updateVault((v) => ({ ...v, categories: moveCategory(v.categories, c.id, -1) }))}>
                    ↑
                  </Button>
                  <Button variant="secondary" disabled={i === list.length - 1} aria-label={`Turunkan ${c.nama}`} onClick={() => void d.updateVault((v) => ({ ...v, categories: moveCategory(v.categories, c.id, 1) }))}>
                    ↓
                  </Button>
                  <Button variant="secondary" onClick={() => setEditing(c)} data-testid={`edit-${c.id}`}>
                    Ubah
                  </Button>
                  {!isProtected(c.id) && (
                    <>
                      <Button variant="secondary" onClick={() => void d.updateVault((v) => ({ ...v, categories: setArchived(v.categories, c.id, !c.arsip) }))} data-testid={`archive-${c.id}`}>
                        {c.arsip ? "Aktifkan" : "Arsipkan"}
                      </Button>
                      <Button variant="danger" onClick={() => setDeleting(c)} data-testid={`delete-${c.id}`}>
                        Hapus
                      </Button>
                    </>
                  )}
                </div>
                {isProtected(c.id) && <p className="dc-label">Kategori bawaan, tidak bisa dihapus atau diarsipkan.</p>}
              </div>
            </Card>
          ))}
        </div>
      </section>
    );
  };

  return (
    <>
      <header>
        <Link href="/profil">‹ Profil</Link>
        <h1 className="dc-title">Kategori</h1>
        <p className="dc-subtitle">Menghapus kategori yang sudah dipakai sama dengan mengarsipkannya: catatan lama tetap menampilkan nama dan warnanya.</p>
      </header>
      {section("out", "Pengeluaran")}
      {section("in", "Pemasukan")}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Ubah kategori">
        {editing && <CategoryForm tipe={editing.tipe} existing={editing} onDone={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} title="Hapus kategori?">
        {deleting && (
          <div className="dc-stack" data-testid="cat-delete-confirm">
            <p>
              Hapus kategori &ldquo;{deleting.nama}&rdquo;? Jika sudah dipakai catatan, kategori hanya diarsipkan.
            </p>
            <div className="dc-row">
              <Button variant="secondary" onClick={() => setDeleting(null)}>
                Batal
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void confirmDelete(deleting)} data-testid="cat-delete-yes">
                {busy ? "Memeriksa..." : "Ya, hapus"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
