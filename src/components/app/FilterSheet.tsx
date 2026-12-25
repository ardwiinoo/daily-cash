"use client";

import { Button } from "@/components/Button";
import { DateField } from "@/components/DateField";
import { LazySheet } from "@/components/LazySheet";
import { dismiss } from "@/components/dismiss";
import { sorted, type Category } from "@/lib/domain/categories";
import { type Filter, NO_FILTER } from "./filter";
import styles from "./app.module.css";
import { CategoryField } from "./CategoryField";

/** Narrows Riwayat. Changes apply at once; the button only closes the sheet. */
export function FilterSheet({ value, cats, today, onChange, onClose }: { value: Filter; cats: Category[]; today: string; onChange: (f: Filter) => void; onClose: () => void }) {
  return (
    <LazySheet
      open
      onClose={onClose}
      title="Filter"
      actions={
        <>
          <Button onClick={dismiss}>Lihat hasil</Button>
          <Button variant="ghost" disabled={!value.cat && !value.from && !value.to} onClick={() => onChange(NO_FILTER)}>Hapus filter</Button>
        </>
      }
    >
      <div className={styles.form}>
        <CategoryField label="Kategori" value={value.cat} cats={cats} options={sorted(cats)} all="Semua kategori" onChange={(cat) => onChange({ ...value, cat })} />
        <DateField label="Dari tanggal" value={value.from} max={value.to || today} optional placeholder="Dari awal" onChange={(from) => onChange({ ...value, from })} />
        <DateField label="Sampai tanggal" value={value.to} min={value.from || undefined} max={today} optional placeholder="Sampai hari ini" onChange={(to) => onChange({ ...value, to })} />
      </div>
    </LazySheet>
  );
}
