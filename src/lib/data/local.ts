import { clearAccount, loadAccount } from "@/lib/crypto/keystore";
import { clearCache } from "./cache";
import { loadOffline, queueHint } from "./offline";

/** Kosongkan antrean offline (memuat modulnya hanya bila mungkin ada isinya). */
async function clearQueue(): Promise<void> {
  if (queueHint.get() !== "0") await loadOffline().then((o) => o.queueClear()).catch(() => {});
  queueHint.set("0");
}

/** Hapus semua data lokal milik akun ini di perangkat: kunci, antrean, dan salinan vault. */
/** Hapus Cache Storage selain aset statis (jaring pengaman: SW tidak seharusnya menyimpan data dinamis). */
async function clearDynamicCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const keep = /^(workbox-precache|next-static|static-assets)/;
  for (const k of await caches.keys()) if (!keep.test(k)) await caches.delete(k);
}

/** Hapus semua data lokal milik akun ini di perangkat: kunci, antrean, salinan vault, dan cache dinamis. */
export async function wipeLocal(): Promise<void> {
  await clearDynamicCaches().catch(() => {});
  await clearAccount().catch(() => {});
  await clearQueue();
  await clearCache().catch(() => {});
}

/**
 * Dipanggil sebelum menyimpan kunci akun baru. Antrean dan salinan milik akun lain tidak boleh
 * terkirim atas nama pengguna ini, jadi dibuang; milik akun yang sama dipertahankan (sesi habis lalu masuk lagi).
 */
export async function prepareLocalFor(userId: string): Promise<void> {
  const prev = await loadAccount().catch(() => null);
  if (prev && prev.userId !== userId) {
    await clearQueue();
    await clearCache().catch(() => {});
  } else if (!prev) {
    await clearQueue();
    await clearCache().catch(() => {});
  }
}
