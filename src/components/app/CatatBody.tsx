"use client";

import dynamic from "next/dynamic";
import { nowDate } from "@/lib/client/clock";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { LazySheet } from "@/components/LazySheet";
import { Numpad } from "@/components/Numpad";
import palette from "@/components/palette.module.css";
import { activeFor } from "@/lib/domain/categories";
import { dateChip, dateLong, isAllowedDate, todayLocal, yesterday } from "@/lib/domain/dates";
import { greeting } from "@/lib/domain/greeting";
import { type Tone, toneFor } from "@/lib/domain/look";
import { backspace, pressDigit } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import { ArtNote, Empty } from "./Empty";
import styles from "./app.module.css";
import { CategoryBadge } from "./Badge";
import look from "./badge.module.css";
import { typed } from "./money";
import { useGuide } from "./useGuide";
import { useSaveEntry } from "./useSaveEntry";

const Calendar = dynamic(() => import("@/components/Calendar").then((m) => m.Calendar), { ssr: false });
const CategorySheet = dynamic(() => import("./CategorySheet").then((m) => m.CategorySheet), { ssr: false });

const ScanSheet = dynamic(() => import("./ScanSheet").then((m) => m.ScanSheet), { ssr: false });

/** Categories in the folded row, before "Semua". */
const FIRST = 3;

type Mode = "today" | "yesterday" | "other";
type Part = "cat" | "date" | "note";

export function CatatBody() {
  const app = useApp();
  const saveEntry = useSaveEntry();
  const [type, setType] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState(0);
  const [catId, setCatId] = useState("");
  const [mode, setMode] = useState<Mode>("today");
  const [other, setOther] = useState("");
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<null | "date" | "cat" | "scan">(null);
  /** The unfolded part, or the one that a choice has just folded. */
  const [{ open, folded }, setPart] = useState<{ open: Part | null; folded?: Part }>({ open: null });
  const parts = useId();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState(false);
  const guide = useGuide(true);
  const { ctx, store } = app;

  useEffect(() => {
    // Asked once the form is usable. Only a successful answer without entries shows the invitation.
    let alive = true;
    (async () => {
      const { loadMonth } = await import("@/lib/client/entries");
      const r = await loadMonth(ctx!, todayLocal(nowDate()), await store.all());
      if (alive && r.ok && !r.offline && r.entries.length === 0) setInvite(true);
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ctx, store]);

  useEffect(() => {
    // After a choice the part is gone, so the focus goes back to the button that opened it.
    if (folded) document.getElementById(`${parts}-${folded}-button`)?.focus();
  }, [folded, parts]);

  const now = nowDate();
  const today = todayLocal(now);
  const known = app.vault?.categories ?? [];
  const cats = activeFor(known, type);
  const chosen = cats.find((c) => c.id === catId) ?? cats[0];
  const date = mode === "today" ? today : mode === "yesterday" ? yesterday(today) : other;

  async function save() {
    setError("");
    if (!app.ctx || !chosen) return;
    if (amount <= 0) return setError("Isi nominalnya dulu ya.");
    if (!isAllowedDate(date, today)) return setError("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.");
    setBusy(true);
    await saveEntry({ amt: amount, type, cat: chosen.id, note, date });
    setBusy(false);
    setInvite(false);
    setAmount(0);
    setNote("");
    setMode("today");
    setPart({ open: null });
  }

  // The chosen category is always in the folded row. Unfolding adds the others below, so nothing in the row moves.
  const first = cats.slice(0, FIRST);
  if (chosen && !first.includes(chosen)) first[FIRST - 1] = chosen;
  const rest = cats.filter((c) => !first.includes(c));

  const fold = (part: Part) => setPart({ open: null, folded: part });
  const pickCat = (id: string) => {
    setCatId(id);
    if (open === "cat") fold("cat");
  };
  const pickMode = (m: Mode) => {
    setMode(m);
    fold("date");
  };
  const pickDay = (d: string) => {
    setOther(d);
    pickMode(d === today ? "today" : d === yesterday(today) ? "yesterday" : "other");
  };
  const noteKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault(); // or the same key press would tap the button that gets the focus
    fold("note");
  };
  const toggle = (part: Part) => ({
    id: `${parts}-${part}-button`,
    "aria-expanded": open === part,
    "aria-controls": open === part ? `${parts}-${part}` : undefined,
    onClick: () => setPart({ open: open === part ? null : part }),
  });
  const tile = (c: (typeof cats)[number]) => (
    <Tile key={c.id} tone={toneFor(known, c.id)} pressed={c.id === chosen?.id} onClick={() => pickCat(c.id)} label={c.name}>
      <CategoryBadge cats={known} id={c.id} small />
    </Tile>
  );

  return (
    <main className={`${styles.page} ${styles.catat} ${styles.enter}`} data-toast="top">
      <h1 className={styles.title}>{greeting(now.getHours(), app.vault?.name ?? "")}</h1>

      {!app.online ? <p className={styles.notice}>Kamu sedang offline. Catatan tetap tersimpan di perangkat dan dikirim nanti. Mengubah kategori butuh koneksi.</p> : null}
      {app.pending > 0 ? <p className={styles.muted}>{app.pending} catatan menunggu terkirim.</p> : null}

      <div className={styles.typeRow}>
        <div className={styles.row} role="group" aria-label="Jenis catatan">
          <Chip tone="mawar" pressed={type === "out"} onClick={() => setType("out")}>Keluar</Chip>
          <Chip tone="mint" pressed={type === "in"} onClick={() => setType("in")}>Masuk</Chip>
        </div>
        {app.scan ? (
          <button type="button" className={styles.scan} aria-label="Pindai struk" onClick={() => setSheet("scan")}>
            <Icon name="scan" className={styles.icon} />
            Pindai
          </button>
        ) : null}
      </div>

      <p className={styles.amount} data-testid="amount">
        <span className={styles.sr}>Nominal </span>{typed(amount)}
      </p>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}

      <div className={styles.unfold} role="group" aria-label="Kategori">
        <div className={look.tiles}>
          {first.map(tile)}
          <button type="button" className={look.tile} {...toggle("cat")}>
            <Icon name={open === "cat" ? "close" : "grid"} className={styles.icon} />
            <span className={look.label}>{open === "cat" ? "Tutup" : "Semua"}<span className={styles.sr}> kategori</span></span>
          </button>
        </div>
        {open === "cat" ? (
          <div id={`${parts}-cat`} className={`${look.tiles} ${styles.part}`}>
            {rest.map(tile)}
            <button type="button" className={look.tile} onClick={() => setSheet("cat")}>
              <Icon name="settings" className={styles.icon} />
              <span className={look.label}>Kelola<span className={styles.sr}> kategori</span></span>
            </button>
          </div>
        ) : null}
      </div>

      <div className={styles.unfold}>
        <div className={styles.details}>
          <button type="button" className={styles.detail} data-on={mode !== "today" || undefined} {...toggle("date")}>
            <Icon name="calendar" className={styles.icon} />
            <span className={styles.sr}>Tanggal: </span>
            {mode === "today" ? "Hari ini" : mode === "yesterday" ? "Kemarin" : <><span aria-hidden="true">{dateChip(other, today)}</span><span className={styles.sr}>{dateLong(other)}</span></>}
          </button>
          <button type="button" className={styles.detail} {...toggle("note")}>
            <Icon name="edit" className={styles.icon} />
            {note.trim() ? <span className={styles.sr}>Catatan: </span> : null}
            <span className={styles.cut}>{note.trim() || "Tambah catatan"}</span>
          </button>
        </div>
        {open === "date" ? (
          <div id={`${parts}-date`} className={`${styles.row} ${styles.dates} ${styles.part}`} role="group" aria-label="Tanggal">
            <Chip pressed={mode === "today"} onClick={() => pickMode("today")}>Hari ini</Chip>
            <Chip pressed={mode === "yesterday"} onClick={() => pickMode("yesterday")}>Kemarin</Chip>
            <Chip pressed={mode === "other"} onClick={() => setSheet("date")}>Tanggal lain</Chip>
          </div>
        ) : null}
        {open === "note" ? (
          <div id={`${parts}-note`} className={styles.part}>
            <Field label="Catatan (boleh kosong)" hideLabel placeholder="Catatan (boleh kosong)" autoFocus enterKeyHint="done" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} onKeyDown={noteKey} hint={[...note].length > 150 ? `${[...note].length}/200` : undefined} autoComplete="off" />
          </div>
        ) : null}
      </div>

      <Numpad onDigit={(d) => { setError(""); setAmount((a) => pressDigit(a, d)); }} onBackspace={() => setAmount((a) => backspace(a))} onClear={() => setAmount(0)} />

      <div className={styles.save}>
        <Button onClick={save} busy={busy}>Simpan</Button>
      </div>

      {invite ? (
        <Empty art={<ArtNote />} text="Belum ada catatan bulan ini. Mulai dari satu pengeluaran hari ini ya.">
          <Button variant="secondary" onClick={guide.open}>Lihat panduan</Button>
        </Empty>
      ) : null}

      {guide.sheet}
      {sheet === "date" ? (
        <LazySheet open onClose={() => setSheet(null)} title="Pilih tanggal">
          <Calendar value={other} today={today} max={today} onPick={(d) => { pickDay(d); setSheet(null); }} />
        </LazySheet>
      ) : null}
      {sheet === "scan" ? <ScanSheet cat={type === "out" ? (chosen?.id ?? "") : ""} onClose={() => setSheet(null)} /> : null}
      {sheet === "cat" ? <CategorySheet onClose={() => setSheet(null)} /> : null}
    </main>
  );
}

function Tile({ tone, pressed, onClick, label, children }: { tone: Tone; pressed: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button type="button" className={`${look.tile} ${palette[tone]}`} aria-pressed={pressed} onClick={onClick}>
      {children}
      <span className={look.label}>{label}</span>
    </button>
  );
}
