"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/Button";
import Sheet from "@/components/Sheet";
import styles from "./app.module.css";
import a from "./art.module.css";

const Art = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 160 160" className={a.guide} aria-hidden="true" focusable="false">{children}</svg>
);

export const STEPS: { title: string; text: string; art: ReactNode }[] = [
  {
    title: "Catat dalam beberapa ketukan",
    text: "Ketik nominalnya, pilih kategori, lalu Simpan. Tanggal dan catatan boleh dibiarkan. Salah ketik? Tinggal ketuk Urungkan.",
    art: (
      <Art>
        <rect x="44" y="12" width="72" height="136" rx="12" className={a.paper} />
        <rect x="54" y="26" width="52" height="22" rx="6" className={a.lavender} />
        <path d="M60 64h8M76 64h8M92 64h8M60 80h8M76 80h8M92 80h8M60 96h8M76 96h8M92 96h8" className={a.line} />
        <rect x="54" y="112" width="52" height="20" rx="6" className={a.mint} />
      </Art>
    ),
  },
  {
    title: "Langganan tidak langsung memotong",
    text: "Tagihan seperti Netflix tampil sebagai perkiraan. Saldomu baru berkurang setelah kamu menandainya dibayar.",
    art: (
      <Art>
        <rect x="22" y="30" width="86" height="94" rx="10" className={a.paper} />
        <path d="M22 54h86M44 18v24M86 18v24" className={a.line} />
        <rect x="38" y="70" width="54" height="34" rx="8" className={a.mentega} />
        <circle cx="116" cy="112" r="24" className={a.mint} />
        <path d="M106 112l7 8 14-15" className={a.tick} />
      </Art>
    ),
  },
  {
    title: "Target dan jatah harian",
    text: "Atur target bulanan di Ringkasan. Kas Harian menghitung jatah yang nyaman dipakai per hari dan mengingatkan pelan saat mendekati batas.",
    art: (
      <Art>
        <circle cx="80" cy="80" r="56" className={a.lavender} />
        <path d="M80 80V24a56 56 0 0 1 48 84z" className={a.mint} />
        <circle cx="80" cy="80" r="26" className={a.paper} />
        <path d="M70 80h20M80 70v20" className={a.line} />
      </Art>
    ),
  },
  {
    title: "Jaga frasamu",
    text: "Catatanmu dikunci dengan 12 kata pemulihan. Kalau frasanya hilang, tidak ada yang bisa mengembalikan datanya.",
    art: (
      <Art>
        <path d="M54 72V54a26 26 0 0 1 52 0v18" className={a.line} />
        <rect x="38" y="72" width="84" height="66" rx="12" className={a.lavender} />
        <path d="M56 94h20M84 94h20M56 114h20M84 114h20" className={a.line} />
      </Art>
    ),
  },
];

export const INSTALL = "Pasang ke layar utama? Android: menu ⋮, lalu Instal aplikasi. iPhone: tombol Bagikan, lalu Tambah ke Layar Utama.";

const installed = () => window.matchMedia?.("(display-mode: standalone)").matches ?? false;
/** Closing the dialog itself gives focus back to whatever opened it, then reports through `onClose`. */
const leave = (e: MouseEvent) => (e.currentTarget.closest("dialog") as HTMLDialogElement).close();

/** Four short steps for new people. Every way out counts as "seen". */
export function GuideSheet({ onClose }: { onClose: () => void }) {
  const [n, setN] = useState(0);
  const [hint] = useState(() => !installed());
  const step = STEPS[n];
  const last = n === STEPS.length - 1;
  return (
    <Sheet open onClose={onClose} title={step.title} focusTitle>
      <div className={a.body}>
        {step.art}
        <p className={styles.muted}>Langkah {n + 1} dari {STEPS.length}</p>
        <p>{step.text}</p>
        {last && hint ? <p>{INSTALL}</p> : null}
        <div className={a.dots} aria-hidden="true">{STEPS.map((s, i) => <span key={s.title} className={a.dot} data-on={i === n} />)}</div>
        <div className={a.actions}>
          {last ? null : <Button variant="ghost" onClick={leave}>Lewati</Button>}
          {n > 0 ? <Button variant="secondary" onClick={() => setN(n - 1)}>Kembali</Button> : null}
          {last ? <Button onClick={leave}>Mulai mencatat</Button> : <Button onClick={() => setN(n + 1)}>Lanjut</Button>}
        </div>
      </div>
    </Sheet>
  );
}
