import { useState } from "react";
import { Switch } from "@/components/Switch";
import { useToast } from "@/components/Toast";
import { nowIso } from "@/lib/client/clock";
import { mayScan, withConsent } from "@/lib/domain/scan";
import { useApp } from "./AppProvider";
import styles from "./app.module.css";

/** Profil: gives or withdraws the permission to scan receipts. */
export function ScanCard() {
  const app = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function change(on: boolean) {
    if (busy) return;
    setBusy(true);
    const r = await app.changeVault((v) => ({ ok: true, value: withConsent(v, on ? nowIso() : null) }));
    setBusy(false);
    toast(r.ok ? (on ? "Pindai struk diizinkan." : "Izin pindai struk dicabut.") : "Butuh koneksi untuk mengubah izin. Coba lagi saat online ya.");
  }

  return (
    <section className={styles.col} aria-labelledby="scan-h">
      <h2 id="scan-h" className={styles.heading}>Pindai struk</h2>
      <Switch label="Izinkan pindai struk" checked={mayScan(app.vault)} onChange={(on) => void change(on)} />
      <p className={styles.muted}>
        Ini satu-satunya pengecualian dari enkripsi. Foto struk yang kamu pindai bisa dibaca server kami dan layanan AI pihak ketiga selama diproses. Server kami tidak menyimpannya, tetapi layanan AI punya aturan sendiri.
      </p>
    </section>
  );
}
