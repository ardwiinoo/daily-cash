"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { clearAccount, loadAccount } from "@/lib/crypto/keystore";

/**
 * Sesi sah tetapi kunci enkripsi tidak ada di perangkat ini (data situs dihapus,
 * atau peramban lain): data tidak bisa dibaca. Keluar lalu minta frasa lagi.
 */
export default function KeyGuard({ userId }: { userId: string }) {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let ok = false;
      try {
        const acc = await loadAccount();
        ok = !!acc && acc.userId === userId;
      } catch {
        ok = false;
      }
      if (ok || cancelled) return;
      await api("POST", "/api/auth/logout");
      await clearAccount().catch(() => {});
      router.replace("/masuk");
      router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, router]);
  return null;
}
