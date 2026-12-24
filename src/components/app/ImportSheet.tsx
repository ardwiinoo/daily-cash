"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { LazySheet } from "@/components/LazySheet";
import { useToast } from "@/components/Toast";
import { nowIso, nowMs } from "@/lib/client/clock";
import { commitImport, prepareImport, waitSent } from "@/lib/client/import";
import { MAX_BYTES, MAX_ENTRIES, MAX_ROWS, type Plan } from "@/lib/domain/import-csv";
import { formatRupiah } from "@/lib/domain/money";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

type Step = { name: "choose" } | { name: "reading"; seen: number } | { name: "preview"; plan: Plan } | { name: "saving"; done: number; total: number; left: number | null } | { name: "done"; added: number; plan: Plan; waiting: number };

const FILE_ERROR: Record<string, string> = {
  empty: "Filenya kosong.",
  too_large: `Filenya terlalu besar (maksimal ${MAX_BYTES / 1024 / 1024} MB).`,
  too_many_rows: `Barisnya terlalu banyak (maksimal ${formatRupiah(MAX_ROWS)} baris).`,
};

/** Choose a CSV, look at the preview, confirm, watch it save. Everything is read and encrypted on this device. */
export function ImportSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const toast = useToast();
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [error, setError] = useState("");

  async function pick(file: File | undefined) {
    setError("");
    if (!file || !app.ctx) return;
    if (!app.online) return setError("Butuh koneksi untuk mengimpor. Coba lagi saat online ya.");
    if (file.size > MAX_BYTES) return setError(FILE_ERROR.too_large);
    setStep({ name: "reading", seen: 0 });
    const text = await file.text();
    const r = await prepareImport(app.ctx, await app.store.all(), app.vault?.categories ?? [], text, nowIso(), (n) => setStep({ name: "reading", seen: n }));
    if (r.ok) return setStep({ name: "preview", plan: r.plan });
    setStep({ name: "choose" });
    if (r.reason === "file") setError(r.error.error === "missing_column" ? `Kolom "${r.error.column}" tidak ada di file ini.` : FILE_ERROR[r.error.error]);
    else setError(r.reason === "network" ? "Butuh koneksi untuk mengimpor. Coba lagi saat online ya." : "Belum berhasil membaca catatanmu. Coba lagi ya.");
  }

  async function confirm(plan: Plan) {
    if (!app.ctx) return;
    setError("");
    setStep({ name: "saving", done: 0, total: plan.ready.length, left: null });
    const r = await commitImport(app.ctx, app.changeVault, app.save, plan, nowMs(), (done, total) => setStep({ name: "saving", done, total, left: null }));
    if (!r.ok) {
      setStep({ name: "preview", plan });
      setError(r.reason === "refused" ? `Impor ini membuat jumlah catatan lebih dari ${formatRupiah(MAX_ENTRIES)}, jadi tidak disimpan.` : "Belum berhasil menyimpan. Pastikan online lalu coba lagi ya.");
      return;
    }
    const waiting = await waitSent(app.store, r.ids, (left) => setStep({ name: "saving", done: plan.ready.length, total: plan.ready.length, left }));
    setStep({ name: "done", added: plan.ready.length, plan, waiting });
    toast(`${plan.ready.length} catatan ditambahkan.`);
  }

  return (
    <LazySheet open onClose={onClose} title="Impor CSV">
      <div className={styles.col}>
        {step.name === "choose" ? (
          <>
            <p className={styles.muted}>Pilih file CSV dari ekspor Kas Harian (v2 atau v3). File dibaca di perangkatmu dan dienkripsi sebelum dikirim.</p>
            <label className={`${styles.label} ${styles.pick}`}>
              File CSV
              <input type="file" accept=".csv,text/csv" onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
          </>
        ) : null}

        {step.name === "reading" ? (
          <p role="status">Memeriksa file dan catatanmu… {step.seen > 0 ? `${formatRupiah(step.seen)} catatan sudah dibuka.` : ""}</p>
        ) : null}

        {step.name === "preview" ? <Preview plan={step.plan} /> : null}

        {step.name === "saving" ? (
          <>
            <progress className={styles.grow} max={step.total} value={step.left === null ? step.done : step.total - step.left} aria-label="Kemajuan impor" />
            <p role="status">
              {step.left === null ? `Menyiapkan ${formatRupiah(step.done)} dari ${formatRupiah(step.total)}…` : `Mengirim… sisa ${formatRupiah(step.left)}.`}
            </p>
          </>
        ) : null}

        {step.name === "done" ? (
          <>
            <p>
              Selesai. {formatRupiah(step.added)} catatan ditambahkan, {formatRupiah(step.plan.duplicates)} sudah ada, {formatRupiah(step.plan.invalid.length)} baris dilewati.
            </p>
            {step.waiting > 0 ? <p className={styles.muted}>{formatRupiah(step.waiting)} catatan menunggu koneksi dan akan terkirim sendiri saat online.</p> : null}
          </>
        ) : null}

        {error ? <p role="alert" className={styles.error}>{error}</p> : null}

        <div className={styles.row}>
          {step.name === "preview" ? (
            <Button onClick={() => void confirm(step.plan)} disabled={step.plan.ready.length === 0 || step.plan.overLimit}>
              {step.plan.ready.length === 0 ? "Tidak ada yang diimpor" : `Impor ${formatRupiah(step.plan.ready.length)} catatan`}
            </Button>
          ) : null}
          {step.name !== "saving" && step.name !== "reading" ? (
            <Button variant={step.name === "done" ? "primary" : "ghost"} onClick={onClose}>
              {step.name === "done" ? "Tutup" : "Batal"}
            </Button>
          ) : null}
        </div>
      </div>
    </LazySheet>
  );
}

const rp = (n: number) => `Rp ${formatRupiah(n)}`;

function Preview({ plan }: { plan: Plan }) {
  return (
    <>
      <p>
        <strong>{formatRupiah(plan.ready.length)}</strong> catatan siap diimpor
        {plan.from && plan.to ? ` (${plan.from} sampai ${plan.to})` : ""}. Masuk {rp(plan.income)}, keluar {rp(plan.expense)}.
      </p>
      <ul className={styles.list} aria-label="Ringkasan pratinjau">
        <li>{formatRupiah(plan.duplicates)} sudah ada, jadi dilewati.</li>
        <li>{formatRupiah(plan.invalid.length)} baris tidak valid dan dilewati.</li>
        {plan.cut > 0 ? <li>{formatRupiah(plan.cut)} catatan dipotong jadi 200 huruf.</li> : null}
        {plan.unreadable > 0 ? <li>{formatRupiah(plan.unreadable)} catatan lamamu tidak bisa dibuka, jadi tidak bisa dicocokkan untuk cek duplikat.</li> : null}
      </ul>
      {plan.newCategories.length > 0 ? (
        <p>
          Kategori baru yang dibuat: {plan.newCategories.map((c) => c.name).join(", ")}.
          {plan.fallback > 0 ? ` ${formatRupiah(plan.fallback)} catatan masuk ke "Lainnya" karena batas kategori.` : ""}
        </p>
      ) : plan.fallback > 0 ? (
        <p>{formatRupiah(plan.fallback)} catatan masuk ke &quot;Lainnya&quot; karena batas kategori.</p>
      ) : null}
      {plan.invalid.length > 0 ? (
        <details>
          <summary>Lihat baris yang dilewati</summary>
          <ul className={styles.list}>
            {plan.invalid.slice(0, 20).map((i) => (
              <li key={i.row}>Baris {i.row}: {i.reason}</li>
            ))}
            {plan.invalid.length > 20 ? <li>…dan {formatRupiah(plan.invalid.length - 20)} lainnya.</li> : null}
          </ul>
        </details>
      ) : null}
      {plan.overLimit ? <p role="alert" className={styles.error}>Impor ini membuat jumlah catatan lebih dari {formatRupiah(MAX_ENTRIES)}, jadi tidak bisa dilanjutkan.</p> : null}
      <p className={styles.muted}>Tagihan langganan v2 tidak ikut di file CSV, jadi saldo bulan-bulan lama bisa terlihat lebih tinggi dari di v2. Kamu bisa menambah ulang langganannya di Langganan.</p>
    </>
  );
}
