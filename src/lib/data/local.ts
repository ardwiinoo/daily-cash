import { clearAccount, loadAccount } from "@/lib/crypto/keystore";
import { clearCache } from "./cache";
import { queueClear } from "./queue";

/** Hapus semua data lokal milik akun ini di perangkat: kunci, antrean, dan salinan vault. */
export async function wipeLocal(): Promise<void> {
  await clearAccount().catch(() => {});
  await queueClear().catch(() => {});
  await clearCache().catch(() => {});
}

/**
 * Dipanggil sebelum menyimpan kunci akun baru. Antrean dan salinan milik akun lain tidak boleh
 * terkirim atas nama pengguna ini, jadi dibuang; milik akun yang sama dipertahankan (sesi habis lalu masuk lagi).
 */
export async function prepareLocalFor(userId: string): Promise<void> {
  const prev = await loadAccount().catch(() => null);
  if (prev && prev.userId !== userId) {
    await queueClear().catch(() => {});
    await clearCache().catch(() => {});
  } else if (!prev) {
    await queueClear().catch(() => {});
    await clearCache().catch(() => {});
  }
}
