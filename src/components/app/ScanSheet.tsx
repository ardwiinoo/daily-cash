"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { ChoiceChips } from "@/components/ChoiceChips";
import { DateField } from "@/components/DateField";
import { dismiss } from "@/components/dismiss";
import { Field } from "@/components/Field";
import { FileButton } from "@/components/FileButton";
import Sheet from "@/components/Sheet";
import { useFormError } from "@/components/useFormError";
import { api } from "@/lib/client/api";
import { nowDate, nowIso } from "@/lib/client/clock";
import { loadMonth } from "@/lib/client/entries";
import { preparePhoto, sendPhoto } from "@/lib/client/scan";
import { timed } from "@/lib/client/timed";
import { within } from "@/lib/client/within";
import { activeFor } from "@/lib/domain/categories";
import { isAllowedDate, previousMonth, todayLocal } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import { formatRupiah, parseDigits } from "@/lib/domain/money";
import { leftToday, mayScan, myLeft, type Quota, withConsent } from "@/lib/domain/scan";
import { suggestCategory } from "@/lib/domain/shop";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";
import { CategoryField } from "./CategoryField";
import { typed } from "./money";
import scan from "./scan.module.css";
import { useSaveEntry } from "./useSaveEntry";

/** How long the category may wait for older entries once the receipt has been read. */
const HISTORY_MS = 3_000;

type Problem = { title: string; text: string; again?: "same" | "new" };
type Draft = { amount: string; type: "in" | "out"; cat: string; date: string; note: string };
type Step =
  | { name: "consent"; error: string }
  | { name: "pick" }
  | { name: "reading" }
  | { name: "review"; draft: Draft; unsure: boolean; undated: boolean }
  | { name: "problem"; problem: Problem };

const PROBLEMS: Record<string, Problem> = {
  scan_quota_user: { title: "Jatahmu sudah habis", text: "Kamu sudah memakai semua jatah pindai hari ini. Besok bisa dipakai lagi." },
  scan_quota_global: { title: "Jatah hari ini habis", text: "Jatah pindai bersama hari ini sudah habis. Besok bisa dipakai lagi." },
  scan_busy: { title: "Belum bisa dibaca", text: "Layanan pembaca struk sedang sibuk. Jatahmu tidak berkurang.", again: "same" },
  scan_unreadable: { title: "Struk belum terbaca", text: "Coba foto lagi lebih dekat, lurus, dan di tempat terang.", again: "new" },
  rate_limited: { title: "Istirahat dulu ya", text: "Kamu sudah beberapa kali mencoba. Coba lagi sekitar satu jam lagi." },
  network: { title: "Koneksi terputus", text: "Hasilnya belum sampai. Periksa koneksi, lalu coba lagi ya.", again: "same" },
  photo: { title: "Foto belum bisa dibuka", text: "Coba pilih foto lain ya. Jatahmu tidak berkurang.", again: "new" },
  other: { title: "Belum berhasil", text: "Ada yang belum beres di sisi kami. Coba lagi nanti ya.", again: "same" },
};

const TYPES = [
  { value: "out", label: "Keluar", tone: "mawar" },
  { value: "in", label: "Masuk", tone: "mint" },
] as const;

/** From a receipt photo to a filled form. Nothing is saved until "Simpan", and closing at any point changes nothing. */
export function ScanSheet({ cat, onClose }: { cat: string; onClose: () => void }) {
  const app = useApp();
  const save = useSaveEntry();
  const today = todayLocal(nowDate());
  const [step, setStep] = useState<Step>(mayScan(app.vault) ? { name: "pick" } : { name: "consent", error: "" });
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [quota, setQuota] = useState<Quota | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const { ref: fields, ...err } = useFormError<"amount" | "date">();
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => (photo ? () => URL.revokeObjectURL(photo.url) : undefined), [photo]);

  const loadQuota = useCallback(async () => {
    setQuota(null);
    const r = await timed(api)<Quota>("GET", "/api/scan/quota");
    setQuota(r.ok ? r.data : "failed");
  }, []);
  const choosing = step.name === "pick" && app.online;
  useEffect(() => {
    // Asked each time the choices are shown, so the number is the current one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (choosing) void loadQuota();
  }, [choosing, loadQuota]);

  async function agree() {
    setBusy(true);
    const r = await app.changeVault((v) => ({ ok: true, value: withConsent(v, nowIso()) }));
    setBusy(false);
    setStep(r.ok ? { name: "pick" } : { name: "consent", error: "Butuh koneksi untuk menyimpan izinmu. Coba lagi saat online ya." });
  }

  /** Entries of this and last month, for the category. Without them the scan still works. */
  async function recent(): Promise<EntryView[]> {
    if (!app.ctx) return [];
    const queue = await app.store.all();
    const months = await Promise.all([today, previousMonth(today)].map((d) => loadMonth(app.ctx!, d, queue)));
    return months.flatMap((m) => (m.ok ? m.entries : []));
  }

  async function read(blob: Blob) {
    const mine = (running.current = new AbortController());
    setStep({ name: "reading" });
    const history = recent().catch(() => []);
    const r = await sendPhoto(blob, mine.signal);
    if (mine.signal.aborted) return;
    if (!r.ok) return setStep({ name: "problem", problem: PROBLEMS[r.error] ?? PROBLEMS.other });
    const entries = await within(history, HISTORY_MS).catch(() => []);
    if (mine.signal.aborted) return;
    const { total, tanggal, toko, keyakinan } = r.data;
    const dated = tanggal !== null && isAllowedDate(tanggal, today);
    setStep({
      name: "review",
      draft: { amount: formatRupiah(total), type: "out", cat: suggestCategory(toko, app.vault?.categories ?? [], entries) ?? cat, date: dated ? tanggal : today, note: toko },
      unsure: keyakinan === "rendah",
      undated: !dated,
    });
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    const mine = (running.current = new AbortController());
    setPhoto(null);
    setStep({ name: "reading" });
    const blob = await preparePhoto(file);
    if (mine.signal.aborted) return;
    if (!blob) return setStep({ name: "problem", problem: PROBLEMS.photo });
    setPhoto({ blob, url: URL.createObjectURL(blob) });
    await read(blob);
  }

  const toPick = () => {
    running.current?.abort();
    err.clear();
    setStep({ name: "pick" });
  };

  const all = app.vault?.categories ?? [];
  const byHand = (variant: "primary" | "secondary" | "ghost") => <Button variant={variant} onClick={dismiss}>Isi manual</Button>;

  let title: string;
  let actions: ReactNode;
  let body: ReactNode;

  if (step.name === "consent") {
    title = "Sebelum memindai struk";
    actions = <><Button onClick={() => void agree()} busy={busy}>Setuju dan lanjut</Button>{byHand("secondary")}</>;
    body = (
      <>
        <p className={styles.flush}>Foto struk akan keluar dari perangkatmu. Foto dikirim lewat server Kas Harian ke layanan AI pihak ketiga untuk dibaca, jadi selama proses itu isinya tidak terenkripsi.</p>
        <p className={styles.flush}>Server kami tidak menyimpan foto maupun isinya. Layanan AI punya aturan sendiri dan mungkin menyimpan atau memakai foto itu. Sebaiknya jangan pindai struk yang memuat data pribadi.</p>
        <p className={styles.flush}>Catatan yang kamu simpan tetap terenkripsi seperti biasa. Izin ini bisa dicabut kapan saja di Profil.</p>
        {step.error ? <p role="alert" className={styles.error}>{step.error}</p> : null}
      </>
    );
  } else if (step.name === "pick") {
    const known = quota !== null && quota !== "failed" ? quota : null;
    const off = !app.online || !known || leftToday(known) === 0 || myLeft(known) === 0;
    title = "Pindai struk";
    actions = <>{app.online && quota === "failed" ? <Button onClick={() => void loadQuota()}>Coba lagi</Button> : null}{byHand("ghost")}</>;
    body = (
      <>
        <p className={styles.muted}>Pastikan nama toko, tanggal, dan total terlihat jelas. Hasilnya bisa kamu periksa dulu.</p>
        <div className={scan.choices}>
          <FileButton label="Ambil foto" accept="image/*" icon="camera" camera primary disabled={off} onPick={(f) => void pick(f)} />
          <FileButton label="Pilih foto" accept="image/*" icon="photo" disabled={off} onPick={(f) => void pick(f)} />
        </div>
        <div role="status" className={scan.quota}>
          <QuotaText quota={quota} online={app.online} />
        </div>
      </>
    );
  } else if (step.name === "reading") {
    title = "Membaca struk";
    actions = <Button variant="ghost" onClick={toPick}>Batalkan</Button>;
    body = (
      <>
        <div className={scan.photo}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture that only exists in memory */}
          {photo ? <img src={photo.url} alt="Foto strukmu" /> : null}
          <span className={scan.beam} aria-hidden="true" />
        </div>
        <p role="status" className={styles.flush}>Membaca struk…</p>
        <p className={styles.muted}>Paling lama sekitar setengah menit.</p>
      </>
    );
  } else if (step.name === "problem") {
    const { again } = step.problem;
    title = step.problem.title;
    actions = (
      <>
        {again === "same" && photo ? <Button onClick={() => void read(photo.blob)}>Coba lagi</Button> : again ? <Button onClick={toPick}>Pindai ulang</Button> : null}
        {byHand(again ? "secondary" : "primary")}
      </>
    );
    body = <p role="alert" className={styles.flush}>{step.problem.text}</p>;
  } else {
    const d = step.draft;
    const set = (part: Partial<Draft>) => {
      err.clear();
      setStep({ ...step, draft: { ...d, ...part } });
    };
    const options = activeFor(all, d.type);
    const chosen = options.some((o) => o.id === d.cat) ? d.cat : (options[0]?.id ?? "");
    const value = parseDigits(d.amount);
    const keep = async () => {
      err.clear();
      if (!value) return err.fail("Isi nominal dengan angka lebih dari nol.", "amount");
      if (!isAllowedDate(d.date, today)) return err.fail("Tanggalnya belum bisa dipakai. Pilih hari ini atau sebelumnya.", "date");
      setBusy(true);
      await save({ amt: value, type: d.type, cat: chosen, note: d.note, date: d.date });
      onClose();
    };
    title = "Periksa hasil pindai";
    actions = <><Button onClick={() => void keep()} busy={busy}>Simpan</Button><Button variant="secondary" onClick={toPick}>Pindai ulang</Button>{byHand("ghost")}</>;
    body = (
      <>
        {step.unsure ? <p className={styles.notice}>Hasilnya kurang yakin. Cek lagi nominalnya ya.</p> : <p className={styles.muted}>Cocokkan dengan strukmu sebelum disimpan.</p>}
        <Field label="Nominal (Rp)" inputMode="numeric" value={d.amount} error={err.at("amount")} onChange={(e) => set({ amount: e.target.value })} hint={value ? typed(value) : undefined} />
        <ChoiceChips label="Jenis catatan" hideLabel value={d.type} onChange={(type) => set({ type })} options={TYPES} />
        <CategoryField label="Kategori" value={chosen} cats={all} options={options} onChange={(id) => set({ cat: id })} />
        <DateField label="Tanggal" value={d.date} max={today} error={err.at("date")} onChange={(date) => set({ date })} />
        {step.undated ? <p className={styles.notice}>Tanggal di struk tidak terbaca, jadi dipakai hari ini. Cek lagi ya.</p> : null}
        <Field label="Catatan (boleh kosong)" value={d.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} autoComplete="off" />
      </>
    );
  }

  return (
    <Sheet open onClose={onClose} title={title} focusTitle dirty={step.name === "review" && !busy} actions={actions}>
      <div ref={fields} className={styles.form}>{body}</div>
    </Sheet>
  );
}

function QuotaText({ quota, online }: { quota: Quota | "failed" | null; online: boolean }) {
  if (!online) return <p>Kamu sedang offline. Memindai butuh koneksi, tetapi mencatat manual tetap bisa.</p>;
  if (quota === "failed") return <p>Belum bisa mengecek sisa jatah pindai.</p>;
  if (!quota) return <p>Mengecek sisa jatah…</p>;
  const all = leftToday(quota);
  const own = myLeft(quota);
  return (
    <>
      <p><strong>Sisa {all}/{quota.cap} hari ini</strong>, dipakai bersama.</p>
      <p>{all === 0 ? "Jatah bersama sudah habis. Besok bisa dipakai lagi." : own === 0 ? "Jatahmu hari ini sudah habis. Besok bisa dipakai lagi." : `Jatahmu: ${own} dari ${quota.user_cap} lagi.`}</p>
    </>
  );
}
