"use client";

import styles from "@/components/auth/auth.module.css";
import { Button } from "@/components/Button";
import { dismiss } from "@/components/dismiss";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";

type Props = {
  sheet: "data" | "account" | "invite";
  confirm: string;
  setConfirm: (v: string) => void;
  busy: boolean;
  newToken: string;
  onClose: () => void;
  onWipe: (kind: "data" | "account") => void;
};

/** Confirmation and invite sheets, loaded only when one is opened. */
export function ProfileSheets({ sheet, confirm, setConfirm, busy, newToken, onClose, onWipe }: Props) {
  if (sheet === "invite")
    return (
      <LazySheet open onClose={onClose} title="Undangan baru" actions={<Button onClick={dismiss}>Selesai</Button>}>
        <div className={styles.form}>
          <p className={styles.lead}>Salin kode ini sekarang dan kirim ke temanmu. Kode ini tidak akan ditampilkan lagi.</p>
          <p className={styles.token} data-testid="invite-token">{newToken}</p>
        </div>
      </LazySheet>
    );
  return (
    <LazySheet open onClose={onClose} title={sheet === "data" ? "Hapus semua data?" : "Hapus akun?"} actions={<><Button variant="danger" onClick={() => onWipe(sheet)} busy={busy} disabled={confirm !== "HAPUS"}>Hapus</Button><Button variant="secondary" onClick={dismiss}>Batal</Button></>}>
      <div className={styles.form}>
        <p className={styles.lead}>
          {sheet === "data"
            ? "Semua catatan dan pengaturanmu akan dihapus dan tidak bisa dikembalikan."
            : "Akun beserta semua datanya akan dihapus dan tidak bisa dikembalikan."}
        </p>
        <Field label="Ketik HAPUS untuk lanjut" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </div>
    </LazySheet>
  );
}
