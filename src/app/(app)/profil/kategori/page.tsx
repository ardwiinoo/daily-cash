"use client";

import { useState } from "react";
import CategoryForm from "@/components/app/CategoryForm";
import BackButton from "@/components/ui/BackButton";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { MoreIcon } from "@/components/ui/Icons";
import Section from "@/components/ui/Section";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { isProtected, type Category, type CategoryType } from "@/lib/domain/categories";
import { categoriesOfType, moveCategory, removeCategory, setArchived } from "@/lib/domain/categories-edit";

export default function KategoriPage() {
  const d = useData();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [menu, setMenu] = useState<Category | null>(null); // menu aksi ("…") per kategori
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
      <Section id={`sec-${tipe}`} title={title}>
        <div className="dc-rows">
          {list.map((c, i) => (
            <Card key={c.id}>
              <div className="dc-cat-row" data-testid={`catrow-${c.id}`}>
                <span className="dc-cat-name">
                  <span className="dc-dot" data-color={c.warna} aria-hidden="true">
                    {c.ikon}
                  </span>
                  <strong>{c.nama}</strong>
                  {c.arsip && <span className="dc-label">(arsip)</span>}
                </span>
                <span className="dc-cat-actions">
                  <Button variant="ghost" className="dc-icon-only" disabled={i === 0} aria-label={`Naikkan ${c.nama}`} onClick={() => void d.updateVault((v) => ({ ...v, categories: moveCategory(v.categories, c.id, -1) }))}>
                    ↑
                  </Button>
                  <Button variant="ghost" className="dc-icon-only" disabled={i === list.length - 1} aria-label={`Turunkan ${c.nama}`} onClick={() => void d.updateVault((v) => ({ ...v, categories: moveCategory(v.categories, c.id, 1) }))}>
                    ↓
                  </Button>
                  <Button variant="ghost" className="dc-icon-only" aria-label={`Aksi untuk ${c.nama}`} aria-haspopup="dialog" onClick={() => setMenu(c)} data-testid={`more-${c.id}`}>
                    <MoreIcon />
                  </Button>
                </span>
              </div>
            </Card>
          ))}
        </div>
      </Section>
    );
  };

  return (
    <>
      <header className="dc-page-header">
        <BackButton href="/profil">Profil</BackButton>
        <h1 className="dc-title">Kategori</h1>
        <p className="dc-subtitle">Menghapus kategori yang sudah dipakai sama dengan mengarsipkannya: catatan lama tetap menampilkan nama dan warnanya.</p>
      </header>
      {section("out", "Pengeluaran")}
      {section("in", "Pemasukan")}

      <Sheet open={menu !== null} onClose={() => setMenu(null)} title={menu ? menu.nama : "Aksi"}>
        {menu && (
          <div className="dc-menu-list" data-testid="cat-menu">
            <Button
              variant="secondary"
              onClick={() => {
                setEditing(menu);
                setMenu(null);
              }}
              data-testid={`edit-${menu.id}`}
            >
              Ubah nama, ikon, warna
            </Button>
            {!isProtected(menu.id) ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    const c = menu;
                    setMenu(null);
                    void d.updateVault((v) => ({ ...v, categories: setArchived(v.categories, c.id, !c.arsip) }));
                  }}
                  data-testid={`archive-${menu.id}`}
                >
                  {menu.arsip ? "Aktifkan kembali" : "Arsipkan"}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setDeleting(menu);
                    setMenu(null);
                  }}
                  data-testid={`delete-${menu.id}`}
                >
                  Hapus
                </Button>
              </>
            ) : (
              <p className="dc-label">Kategori bawaan, tidak bisa dihapus atau diarsipkan.</p>
            )}
          </div>
        )}
      </Sheet>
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
