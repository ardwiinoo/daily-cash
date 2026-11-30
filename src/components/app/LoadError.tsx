"use client";

import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

/** Keadaan galat yang ramah saat catatan gagal dimuat (jaringan/server): jelas, tenang, dan ada jalan keluar. */
export default function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card>
      <div className="dc-empty" role="alert" data-testid="load-error">
        <p>Catatan belum bisa dimuat. Periksa sinyal Anda, data Anda aman.</p>
        <Button variant="secondary" onClick={onRetry} data-testid="load-retry">
          Coba lagi
        </Button>
      </div>
    </Card>
  );
}
