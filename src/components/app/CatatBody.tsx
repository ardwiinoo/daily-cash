"use client";

import dynamic from "next/dynamic";
import { nowDate, nowIso, nowMs } from "@/lib/client/clock";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { LazySheet } from "@/components/LazySheet";
import { Numpad } from "@/components/Numpad";
import palette from "@/components/palette.module.css";
import { useToast } from "@/components/Toast";
import { newEntryId, sealEntry } from "@/lib/client/entries";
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

const Calendar = dynamic(() => import("@/components/Calendar").then((m) => m.Calendar), { ssr: false });
const CategorySheet = dynamic(() => import("./CategorySheet").then((m) => m.CategorySheet), { ssr: false });

const TILES = 8;

type Mode = "today" | "yesterday" | "other";

export function CatatBody() {
  const app = useApp();
  const toast = useToast();
  const [type, setType] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState(0);
  const [catId, setCatId] = useState("");
  const [mode, setMode] = useState<Mode>("today");
  const [other, setOther] = useState("");
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<null | "date" | "all" | "cat">(null);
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
    const id = newEntryId();
    const op = await sealEntry(app.ctx, id, date, { amt: amount, type, cat: chosen.id, note: note.trim(), ts: nowIso() }, true, nowMs());
    await app.save(op);
    setBusy(false);
    setInvite(false);
    setAmount(0);
    setNote("");
    setMode("today");
    let message = "Tersimpan.";
    const v = app.vault;
    // Only expenses in the current month can cross a target; the check code loads only when a target exists.
    if (v && type === "out" && date.slice(0, 7) === today.slice(0, 7) && (v.target > 0 || Object.keys(v.catTargets).length > 0)) {
      const { checkAfterSaving, recordAlerts } = await import("@/lib/client/summary-data");
      const res = await checkAfterSaving(app.ctx, await app.store.all(), v, today).catch(() => null);
      if (res?.message) {
        message = `Tersimpan. ${res.message}`;
        void recordAlerts(app.changeVault, res.record, today);
      }
    }
    toast(message, { label: "Urungkan", onClick: () => void app.save({ id, kind: "delete", ts: nowMs() }) });
  }

  // Two rows of four. The last place always leads to the rest: the full list, or the settings when everything is in view.
  const all = cats.length > TILES - 1;
  const tiles = cats.slice(0, TILES - 1);
  if (chosen && !tiles.includes(chosen)) tiles[tiles.length - 1] = chosen;

  const pickDay = (d: string) => {
    setOther(d);
    setMode(d === today ? "today" : d === yesterday(today) ? "yesterday" : "other");
  };

  return (
    <main className={`${styles.page} ${styles.catat} ${styles.enter}`} data-toast="top">
      <h1 className={styles.title}>{greeting(now.getHours(), app.vault?.name ?? "")}</h1>

      {!app.online ? <p className={styles.notice}>Kamu sedang offline. Catatan tetap tersimpan di perangkat dan dikirim nanti. Mengubah kategori butuh koneksi.</p> : null}
      {app.pending > 0 ? <p className={styles.muted}>{app.pending} catatan menunggu terkirim.</p> : null}

      <div className={styles.row} role="group" aria-label="Jenis catatan">
        <Chip tone="mawar" pressed={type === "out"} onClick={() => setType("out")}>Keluar</Chip>
        <Chip tone="mint" pressed={type === "in"} onClick={() => setType("in")}>Masuk</Chip>
      </div>

      <p className={styles.amount} data-testid="amount">
        <span className={styles.sr}>Nominal </span>{typed(amount)}
      </p>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}

      <div className={look.tiles} role="group" aria-label="Kategori">
        {tiles.map((c) => (
          <Tile key={c.id} tone={toneFor(known, c.id)} pressed={c.id === chosen?.id} onClick={() => setCatId(c.id)} label={c.name}>
            <CategoryBadge cats={known} id={c.id} small />
          </Tile>
        ))}
        <button type="button" className={look.tile} onClick={() => setSheet(all ? "all" : "cat")}>
          <Icon name={all ? "grid" : "settings"} className={styles.icon} />
          <span className={look.label}>{all ? "Semua" : "Kelola"}<span className={styles.sr}> kategori</span></span>
        </button>
      </div>

      <div className={`${styles.row} ${styles.dates}`} role="group" aria-label="Tanggal">
        <Chip pressed={mode === "today"} onClick={() => setMode("today")}>Hari ini</Chip>
        <Chip pressed={mode === "yesterday"} onClick={() => setMode("yesterday")}>Kemarin</Chip>
        <Chip pressed={mode === "other"} onClick={() => setSheet("date")}>
          {mode === "other" && other ? (
            <>
              <Icon name="calendar" className={styles.icon} />
              <span aria-hidden="true">{dateChip(other, today)}</span>
              <span className={styles.sr}>{dateLong(other)}</span>
            </>
          ) : "Tanggal lain"}
        </Chip>
      </div>

      <Field label="Catatan (boleh kosong)" hideLabel placeholder="Catatan (boleh kosong)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} hint={[...note].length > 150 ? `${[...note].length}/200` : undefined} autoComplete="off" />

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
      {sheet === "all" ? (
        <LazySheet open onClose={() => setSheet(null)} title="Pilih kategori" actions={<Button variant="secondary" onClick={() => setSheet("cat")}>Kelola kategori</Button>}>
          <div className={look.tiles} role="group" aria-label="Semua kategori">
            {cats.map((c) => (
              <Tile key={c.id} tone={toneFor(known, c.id)} pressed={c.id === chosen?.id} onClick={() => { setCatId(c.id); setSheet(null); }} label={c.name}>
                <CategoryBadge cats={known} id={c.id} small />
              </Tile>
            ))}
          </div>
        </LazySheet>
      ) : null}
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
