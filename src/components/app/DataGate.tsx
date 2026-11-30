"use client";

import type { ReactNode } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";
import { useData } from "@/lib/data/store";

/** Menahan halaman sampai kunci dan vault siap; menampilkan skeleton, galat, dan status sinkron. */
export default function DataGate({ children }: { children: ReactNode }) {
  const d = useData();
  if (d.status === "nokey") return null; // KeyGuard mengarahkan ke /masuk
  if (d.status === "loading") {
    return (
      <div aria-busy="true" className="dc-stack">
        <Skeleton width="60%" height="1.75rem" />
        <Card>
          <div className="dc-stack">
            <Skeleton width="40%" height="1rem" />
            <Skeleton height="2.5rem" />
          </div>
        </Card>
        <Skeleton height="12rem" />
      </div>
    );
  }
  if (d.status === "error") {
    return (
      <Card>
        <div className="dc-stack">
          <p className="dc-error" role="alert">
            Data tidak bisa dibuka. Periksa sinyal lalu coba lagi.
          </p>
          <Button onClick={d.retry}>Coba lagi</Button>
        </div>
      </Card>
    );
  }
  return (
    <>
      {(!d.online || d.pendingCount > 0) && (
        <div className="dc-banner" role="status" data-testid="sync-banner">
          {d.online ? `Menyinkronkan ${d.pendingCount} catatan...` : `Offline. ${d.pendingCount} catatan menunggu sinkron dan akan terkirim otomatis saat daring.`}
        </div>
      )}
      {children}
    </>
  );
}
