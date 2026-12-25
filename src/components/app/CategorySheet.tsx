"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { LazySheet } from "@/components/LazySheet";
import { dismiss } from "@/components/dismiss";
import { addCategory, archiveCategory, type Category, type CategoryType, editCategory, moveCategory, newCategoryId, placeCategory, reasonText, restoreCategory, sorted } from "@/lib/domain/categories";
import type { VaultContent } from "@/lib/domain/vault-model";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import { CategoryBadge } from "./Badge";
import look from "./badge.module.css";
import { CategoryForm } from "./CategoryForm";
import { SortList } from "./SortList";

type Op = (list: Category[]) => ReturnType<typeof addCategory>;
type Reason = Parameters<typeof reasonText>[0];

const GROUPS: { type: CategoryType; title: string }[] = [
  { type: "out", title: "Pengeluaran" },
  { type: "in", title: "Pemasukan" },
  { type: "both", title: "Keduanya" },
];
const OFFLINE = "Butuh koneksi untuk mengubah kategori. Coba lagi saat online ya.";

/** Sort, add, change, archive, and restore categories. These edits go to the vault, so they need a connection. */
export function CategorySheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [open, setOpen] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The order right after a drop, until the vault has it (or has refused it). */
  const [draft, setDraft] = useState<Category[] | null>(null);
  const cats = app.vault?.categories ?? [];
  const list = sorted(draft ?? cats);
  const active = list.filter((c) => !c.archived);
  const archived = list.filter((c) => c.archived);
  const current = open && open !== "new" ? (cats.find((c) => c.id === open) ?? null) : null;
  const peers = current ? active.filter((c) => c.type === current.type) : [];

  /** Runs one change on the newest list in the vault. Returns why it did not work, or null. */
  async function change(op: Op): Promise<{ text: string; reason?: Reason } | null> {
    setError("");
    if (!app.online) return { text: OFFLINE };
    setBusy(true);
    const r = await app.changeVault((v: VaultContent) => {
      const out = op(v.categories);
      return out.ok ? { ok: true, value: { ...v, categories: out.value } } : { ok: false, reason: out.reason };
    });
    setBusy(false);
    if (r.ok) return null;
    if (r.reason === "refused") return { text: reasonText(r.detail as Reason), reason: r.detail as Reason };
    return { text: r.reason === "network" ? OFFLINE : "Belum berhasil. Coba lagi ya." };
  }

  async function apply(op: Op, done?: () => void) {
    const bad = await change(op);
    if (bad) setError(bad.text);
    else done?.();
  }

  async function place(id: string, beforeId: string | null) {
    const op: Op = (l) => placeCategory(l, id, beforeId);
    const next = op(cats);
    if (next.ok) setDraft(next.value);
    await apply(op);
    setDraft(null);
  }

  return (
    <LazySheet
      open
      onClose={onClose}
      title="Kategori"
      actions={
        <>
          <Button onClick={() => { setError(""); setOpen("new"); }}>Tambah kategori</Button>
          <Button variant="secondary" onClick={dismiss}>Selesai</Button>
        </>
      }
    >
      <div className={styles.sections}>
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        {GROUPS.map((g) => {
          const items = active.filter((c) => c.type === g.type).map((c) => ({ id: c.id, label: c.name }));
          if (items.length === 0) return null;
          return (
            <section key={g.type} className={styles.col} aria-labelledby={`cat-${g.type}`}>
              <h3 id={`cat-${g.type}`} className={styles.heading}>{g.title}</h3>
              <SortList label={g.title} items={items} disabled={busy} onPlace={place}>
                {(c) => (
                  <button type="button" className={look.open} aria-label={`Ubah ${c.label}`} onClick={() => { setError(""); setOpen(c.id); }}>
                    <CategoryBadge cats={cats} id={c.id} />
                    <span className={look.grow}>{c.label}</span>
                    <Icon name="right" className={look.chevron} />
                  </button>
                )}
              </SortList>
            </section>
          );
        })}
        {archived.length > 0 ? (
          <details>
            <summary>Diarsipkan ({archived.length})</summary>
            <ul className={styles.card} aria-label="Diarsipkan">
              {archived.map((c) => (
                <li key={c.id} className={styles.cardRow}>
                  <span className={styles.withBadge}><CategoryBadge cats={cats} id={c.id} />{c.name}</span>
                  <Button variant="ghost" className={styles.tight} aria-label={`Pulihkan ${c.name}`} disabled={busy} onClick={() => apply((l) => restoreCategory(l, c.id))}>Pulihkan</Button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <p className={styles.muted}>Geser pegangan di kiri untuk mengurutkan. Urutan ini dipakai di Catat.</p>
      </div>

      {open && (open === "new" || current) ? (
        <CategoryForm
          key={open}
          cats={cats}
          category={current}
          busy={busy}
          onClose={() => setOpen(null)}
          onSave={async (input) => {
            const bad = await change((l) => (current ? editCategory(l, current.id, input) : addCategory(l, input, newCategoryId())));
            if (bad) return { text: bad.text, name: bad.reason === "empty" || bad.reason === "too_long" || bad.reason === "duplicate" };
            setOpen(null);
            return null;
          }}
          onMove={(dir) => change((l) => moveCategory(l, current!.id, dir))}
          onArchive={async () => {
            const bad = await change((l) => archiveCategory(l, current!.id));
            if (!bad) setOpen(null);
            return bad;
          }}
          place={{ first: peers[0]?.id === current?.id, last: peers.at(-1)?.id === current?.id }}
        />
      ) : null}
    </LazySheet>
  );
}
