"use client";

import { useToast } from "@/components/Toast";
import { deleteSub, restoreSub } from "@/lib/client/charges";
import type { DroppedSub, Subscription } from "@/lib/domain/subscriptions";
import styles from "./app.module.css";
import { useApp } from "./AppProvider";
import { DeleteQuestion } from "./DeleteQuestion";

/** The only way to delete a subscription. Expenses that were recorded for it are real and stay. */
export function RemoveSub({ sub, onClose, onDone }: { sub: Subscription; onClose: () => void; onDone?: () => void }) {
  const app = useApp();
  const toast = useToast();

  async function putBack(removed: DroppedSub) {
    const r = await restoreSub(app.changeVault, removed);
    if (r.ok) return;
    if (r.reason === "refused") return toast("Daftar langganan sudah penuh, jadi belum bisa dikembalikan.");
    toast("Belum bisa dikembalikan. Coba lagi saat online ya.", { label: "Coba lagi", onClick: () => void putBack(removed) });
  }

  async function remove() {
    const r = app.online ? await deleteSub(app.changeVault, sub.id) : null;
    if (!r || (!r.ok && r.reason === "network")) return "Butuh koneksi untuk menghapus langganan. Coba lagi saat online ya.";
    if (!r.ok) return "Belum berhasil menghapus. Coba lagi ya.";
    onClose();
    onDone?.();
    const { removed } = r;
    toast("Langganan dihapus.", removed ? { label: "Urungkan", onClick: () => void putBack(removed) } : undefined);
  }

  return (
    <DeleteQuestion title={`Hapus ${sub.name}?`} onYes={remove} onClose={onClose}>
      <p className={styles.flush}>Langganan ini hilang dari daftar, tagihan, dan perkiraan. Pembayaran yang sudah tercatat tetap ada di Riwayat dan saldo.</p>
    </DeleteQuestion>
  );
}
