"use client";

import Link from "next/link";

/** Tampilan galat (dimuat malas oleh app/error.tsx supaya tidak ikut JS awal setiap halaman). */
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <main className="dc-app">
      <h1 className="dc-title">Ada kendala</h1>
      <div className="dc-card dc-empty" role="alert">
        <p>Halaman ini tidak bisa ditampilkan. Catatan Anda tidak hilang.</p>
        <div className="dc-row">
          <button type="button" className="dc-btn dc-btn-primary" onClick={reset}>
            Coba lagi
          </button>
          <Link href="/" className="dc-link">Ke beranda</Link>
        </div>
      </div>
    </main>
  );
}
