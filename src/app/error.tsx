"use client";

/** The error object is deliberately never shown. Plain elements and global classes keep this out of the JS budget. */
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="err-page">
      <h1>Ada yang belum berjalan</h1>
      <p>Catatanmu aman.</p>
        <button onClick={reset}>Coba lagi</button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Ke Catat</a>
    </main>
  );
}
