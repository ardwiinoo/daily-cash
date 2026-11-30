"use client";

import { lazy, Suspense } from "react";

// Batas galat untuk seluruh aplikasi. Tampilannya dimuat malas (hanya saat galat benar-benar terjadi).
const ErrorView = lazy(() => import("@/components/ErrorView"));

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Suspense fallback={null}>
      <ErrorView reset={reset} />
    </Suspense>
  );
}
