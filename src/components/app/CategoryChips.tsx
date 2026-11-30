"use client";

import { lazy, Suspense } from "react";
import { useState } from "react";
import Chip from "@/components/ui/Chip";
import Sheet from "@/components/ui/Sheet";
import type { Category, CategoryType } from "@/lib/domain/categories";

// Form kategori baru hanya dimuat saat dibuka (menjaga JS awal kecil).
const CategoryForm = lazy(() => import("./CategoryForm"));

/** Baris kategori yang bisa digulir, dengan tombol "+" di ujung (PRD 8.2). */
export default function CategoryChips({
  categories,
  tipe,
  selectedId,
  onSelect,
  allowAdd = true,
}: {
  categories: Category[];
  tipe: CategoryType;
  selectedId?: string;
  onSelect: (c: Category) => void;
  allowAdd?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="dc-chips" role="group" aria-label="Kategori">
        {categories.map((c) => (
          <Chip key={c.id} color={c.warna} active={c.id === selectedId} onClick={() => onSelect(c)} data-testid={`cat-${c.id}`}>
            <span aria-hidden="true">{c.ikon}</span>&nbsp;{c.nama}
          </Chip>
        ))}
        {allowAdd && (
          <Chip aria-label="Tambah kategori" onClick={() => setAdding(true)} data-testid="cat-add">
            +
          </Chip>
        )}
      </div>
      <Sheet open={adding} onClose={() => setAdding(false)} title={tipe === "out" ? "Kategori pengeluaran baru" : "Kategori pemasukan baru"}>
        <Suspense fallback={null}>
          <CategoryForm
            tipe={tipe}
            onDone={(c) => {
              setAdding(false);
              if (c) onSelect(c);
            }}
          />
        </Suspense>
      </Sheet>
    </>
  );
}

