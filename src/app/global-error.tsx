"use client";

import "../styles/tokens.css";
import "../styles/base.css";

/** Replaces the root layout when it fails, so it renders its own document. Kept tiny: it counts in every route's initial JavaScript. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="id">
      <body>
        <main className="err-page">
          <h1>Ada yang belum berjalan</h1>
          <button onClick={reset}>Coba lagi</button>
        </main>
      </body>
    </html>
  );
}
