"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { Field } from "@/components/Field";
import field from "@/components/Field.module.css";
import { Icon } from "@/components/Icon";
import { LazySheet } from "@/components/LazySheet";
import palette from "@/components/palette.module.css";
import { useFormError } from "@/components/useFormError";
import { type Category, type CategoryType, MAX_NAME } from "@/lib/domain/categories";
import { COLOR_NAMES, COLORS, type Tone, toneFor } from "@/lib/domain/look";
import { iconFor, searchIcons } from "@/lib/icons/list";
import styles from "./app.module.css";
import { Badge, Shape } from "./Badge";
import look from "./badge.module.css";

const TYPES = [
  { value: "out", label: "Pengeluaran" },
  { value: "in", label: "Pemasukan" },
  { value: "both", label: "Keduanya" },
] as const;

export type CategoryInput = { name: string; type: CategoryType; icon?: string; color?: string };

type Props = {
  cats: Category[];
  /** The category to change; nothing means a new one. */
  category: Category | null;
  busy: boolean;
  onClose: () => void;
  /** Returns why it was refused, or nothing when it is saved. */
  onSave: (input: CategoryInput) => Promise<{ text: string; name: boolean } | null>;
  onMove: (dir: "up" | "down") => Promise<{ text: string } | null>;
  onArchive: () => Promise<{ text: string } | null>;
  place: { first: boolean; last: boolean };
};

/** Name and look of one category. Everything chosen here is saved in one step. */
export function CategoryForm({ cats, category, busy, onClose, onSave, onMove, onArchive, place }: Props) {
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<CategoryType>(category?.type ?? "out");
  // Only what the person chose is stored; until then the default may still follow the name.
  const [icon, setIcon] = useState<string | undefined>(undefined);
  const [color, setColor] = useState<Tone | undefined>(undefined);
  const [query, setQuery] = useState("");
  const { ref: fields, ...err } = useFormError<"name">();

  const tone = color ?? (category ? toneFor(cats, category.id) : COLORS[cats.length % COLORS.length]);
  const shownIcon = icon ?? iconFor({ name, icon: category?.icon });
  const found = searchIcons(query);
  const dirty = name !== (category?.name ?? "") || icon !== undefined || color !== undefined;

  async function save() {
    err.clear();
    const bad = await onSave({ name, type, icon, color });
    if (bad) err.fail(bad.text, bad.name ? "name" : undefined);
  }

  async function run(work: Promise<{ text: string } | null>) {
    err.clear();
    const bad = await work;
    if (bad) err.fail(bad.text);
  }

  return (
    <LazySheet
      open
      onClose={onClose}
      dirty={dirty}
      title={category ? "Ubah kategori" : "Tambah kategori"}
      actions={
        <>
          <Button busy={busy} onClick={save}>Simpan</Button>
          {category ? <Button variant="secondary" disabled={busy} onClick={() => run(onArchive())}>Arsipkan</Button> : null}
        </>
      }
    >
      <div ref={fields} className={`${styles.form} ${palette[tone]}`}>
        <p className={`${look.preview} ${styles.flush}`}><Badge look={{ name, icon: shownIcon }} tone={tone} />{name.trim() || "Kategori baru"}</p>
        <Field label="Nama" value={name} maxLength={MAX_NAME} error={err.at("name")} onChange={(e) => { setName(e.target.value); err.clear(); }} autoComplete="off" />
        {category ? null : <ChoiceChips label="Untuk" value={type} onChange={setType} options={TYPES} />}
        {err.general ? <p role="alert" className={styles.error}>{err.general}</p> : null}

        {category ? (
          <div className={styles.row}>
            <Button variant="ghost" className={styles.tight} disabled={busy || place.first} onClick={() => run(onMove("up"))}>Pindah ke atas</Button>
            <Button variant="ghost" className={styles.tight} disabled={busy || place.last} onClick={() => run(onMove("down"))}>Pindah ke bawah</Button>
          </div>
        ) : null}

        <div className={field.field}>
          <span id="color-l" className={field.label}>Warna</span>
          <div role="group" aria-labelledby="color-l" className={look.colors}>
            {COLORS.map((c) => (
              <button key={c} type="button" className={`${look.color} ${palette[c]}`} aria-label={COLOR_NAMES[c]} aria-pressed={c === tone} onClick={() => setColor(c)}>
                {c === tone ? <Icon name="check" /> : null}
              </button>
            ))}
          </div>
        </div>

        <Field label="Cari ikon" placeholder="Misalnya kopi atau bensin" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        {found.length === 0 ? <p role="status" className={styles.muted}>Belum ada ikon untuk kata itu. Coba kata lain ya.</p> : null}
        {found.map((g) => (
          <div key={g.group} className={field.field}>
            <span className={field.label}>{g.group}</span>
            <div role="group" aria-label={g.group} className={look.icons}>
              {g.icons.map((i) => (
                <button key={i.key} type="button" className={look.iconChoice} title={i.name} aria-label={i.name} aria-pressed={i.key === shownIcon} data-icon={i.key} onClick={() => setIcon(i.key)}>
                  <Shape icon={i.key} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </LazySheet>
  );
}
