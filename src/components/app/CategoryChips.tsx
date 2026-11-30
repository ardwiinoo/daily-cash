"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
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
  const rowRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false); // masih ada chip di kanan yang belum terlihat

  const measure = useCallback(() => {
    const el = rowRef.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  // Chip aktif selalu terlihat (hanya menggeser baris chip, bukan halaman)
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && chip) {
      const target = chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2;
      row.scrollTo({ left: Math.max(0, target), behavior: "auto" });
    }
    measure();
  }, [selectedId, categories, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  return (
    <>
      <div className="dc-chips-wrap" data-more={more}>
      <div ref={rowRef} className="dc-chips" role="group" aria-label="Kategori" onScroll={measure}>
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

