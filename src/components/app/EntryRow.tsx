"use client";

import Link from "next/link";
import { categoryById, type Category } from "@/lib/domain/categories";
import type { Entry } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";

export function EntryRow({ entry, categories, onOpen }: { entry: Entry; categories: Category[]; onOpen: (id: string) => void }) {
  const cat = categoryById(categories, entry.cat);
  const time = /T(\d{2}:\d{2})/.exec(entry.ts)?.[1] ?? "";
  if (entry.sub) {
    // tagihan langganan otomatis: tidak ada di server, jadi tidak bisa diubah/dihapus di sini
    return (
      <Link href="/langganan" className="dc-row-btn dc-row-link" data-testid="entry-row" data-entry-id={entry.id} data-sub="true">
        <span className="dc-dot" data-color={cat?.warna ?? "lavender"} aria-hidden="true">
          {cat?.ikon ?? "📦"}
        </span>
        <span className="dc-row-main">
          <span className="dc-row-title">{entry.note}</span>
          <span className="dc-row-sub">Langganan · otomatis</span>
        </span>
        <span className="dc-money-out">-{formatRupiah(entry.amt)}</span>
      </Link>
    );
  }
  return (
    <button type="button" className="dc-row-btn" onClick={() => onOpen(entry.id)} data-testid="entry-row" data-entry-id={entry.id}>
      <span className="dc-dot" data-color={cat?.warna ?? "lavender"} aria-hidden="true">
        {cat?.ikon ?? "📦"}
      </span>
      <span className="dc-row-main">
        <span className="dc-row-title">{cat?.nama ?? "Tanpa kategori"}</span>
        <span className="dc-row-sub">
          {entry.note || time}
          {entry.pending ? " · menunggu sinkron" : ""}
        </span>
      </span>
      <span className={entry.type === "in" ? "dc-money-in" : "dc-money-out"}>
        {entry.type === "in" ? "+" : "-"}
        {formatRupiah(entry.amt)}
      </span>
    </button>
  );
}
