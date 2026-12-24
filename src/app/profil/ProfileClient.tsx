"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/components/auth/auth.module.css";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { LazySheet } from "@/components/LazySheet";
import { ToastProvider, useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { forgetKey, signOut } from "@/lib/client/auth";

type Device = { id: string; device_label: string; created_at: string; last_used_at: string; current: boolean };
type Invite = { created_at: string; expires_at: string; used: boolean };
type Sheet = null | "data" | "account" | "invite";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

function Body() {
  const router = useRouter();
  const toast = useToast();
  const [devices, setDevices] = useState<Device[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState("");
  const [newToken, setNewToken] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([api<{ is_owner: boolean }>("GET", "/api/auth/session"), api<{ sessions: Device[] }>("GET", "/api/sessions")]);
    if (!s.ok) {
      router.replace("/masuk");
      return;
    }
    setIsOwner(s.data.is_owner);
    if (d.ok) setDevices(d.data.sessions);
    if (s.data.is_owner) {
      const i = await api<{ invites: Invite[] }>("GET", "/api/invites");
      if (i.ok) setInvites(i.data.invites);
    }
  }, [router]);

  useEffect(() => {
    // Initial fetch on mount; setState runs after the awaited responses.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const close = () => {
    setSheet(null);
    setConfirm("");
    setNewToken("");
  };

  async function leave(everywhere: boolean) {
    setBusy(true);
    await signOut(everywhere);
    router.replace("/masuk");
  }

  async function revoke(id: string) {
    const r = await api("DELETE", `/api/sessions/${id}`);
    toast(r.ok ? "Perangkat dikeluarkan." : "Belum berhasil. Coba lagi ya.");
    await load();
  }

  async function wipe(kind: "data" | "account") {
    setBusy(true);
    const r = await api("DELETE", kind === "data" ? "/api/data" : "/api/account", { confirm });
    setBusy(false);
    if (!r.ok) {
      toast("Belum berhasil. Coba lagi ya.");
      return;
    }
    close();
    if (kind === "account") {
      await forgetKey();
      router.replace("/daftar");
    } else {
      toast("Semua data sudah dihapus.");
    }
  }

  async function makeInvite() {
    setBusy(true);
    const r = await api<{ token: string }>("POST", "/api/invites", {});
    setBusy(false);
    if (!r.ok) {
      toast("Belum berhasil membuat undangan.");
      return;
    }
    setNewToken(r.data.token);
    setSheet("invite");
    await load();
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Profil</h1>

      <section className={styles.section} aria-labelledby="devices-h">
        <h2 id="devices-h" className={styles.heading}>Perangkat aktif</h2>
        <ul className={styles.list}>
          {devices.map((d) => (
            <li key={d.id} className={styles.item}>
              <div>
                <strong>{d.device_label}</strong> {d.current ? <span className={styles.badge}>Perangkat ini</span> : null}
                <p className={styles.meta}>Terakhir dipakai {fmt(d.last_used_at)}</p>
              </div>
              {d.current ? null : (
                <Button variant="ghost" onClick={() => revoke(d.id)} aria-label={`Keluarkan ${d.device_label}`}>
                  Keluarkan
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className={styles.row}>
          <Button variant="secondary" onClick={() => leave(false)} disabled={busy}>Keluar</Button>
          <Button variant="secondary" onClick={() => leave(true)} disabled={busy}>Keluar dari semua perangkat</Button>
        </div>
      </section>

      {isOwner ? (
        <section className={styles.section} aria-labelledby="invites-h">
          <h2 id="invites-h" className={styles.heading}>Undangan</h2>
          <p className={styles.lead}>Kode undangan berlaku 7 hari dan hanya bisa dipakai sekali.</p>
          <ul className={styles.list}>
            {invites.map((i, n) => (
              <li key={n} className={styles.item}>
                <span>Berlaku sampai {fmt(i.expires_at)}</span>
                <span className={styles.meta}>{i.used ? "Sudah dipakai" : "Belum dipakai"}</span>
              </li>
            ))}
          </ul>
          <Button onClick={makeInvite} disabled={busy}>Buat undangan</Button>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="limits-h">
        <h2 id="limits-h" className={styles.heading}>Tentang privasimu</h2>
        <p className={styles.notice}>
          Isi catatanmu dienkripsi di perangkat, server hanya menyimpan data acak. Tetapi pemilik server secara teori bisa mengirim kode berbahaya ke aplikasi ini.
        </p>
        <p className={styles.notice}>Kalau frasa hilang, data tidak bisa dipulihkan oleh siapa pun.</p>
      </section>

      <section className={styles.section} aria-labelledby="danger-h">
        <h2 id="danger-h" className={styles.heading}>Hapus</h2>
        <div className={styles.row}>
          <Button variant="secondary" onClick={() => setSheet("data")}>Hapus semua data</Button>
          <Button variant="secondary" onClick={() => setSheet("account")}>Hapus akun</Button>
        </div>
      </section>

      {sheet === "data" || sheet === "account" ? (
        <LazySheet open onClose={close} title={sheet === "data" ? "Hapus semua data?" : "Hapus akun?"}>
          <div className={styles.form}>
            <p className={styles.lead}>
              {sheet === "data"
                ? "Semua catatan dan pengaturanmu akan dihapus dan tidak bisa dikembalikan."
                : "Akun beserta semua datanya akan dihapus dan tidak bisa dikembalikan."}
            </p>
            <Field label="Ketik HAPUS untuk lanjut" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <div className={styles.row}>
              <Button onClick={() => wipe(sheet)} disabled={busy || confirm !== "HAPUS"}>Hapus</Button>
              <Button variant="secondary" onClick={close}>Batal</Button>
            </div>
          </div>
        </LazySheet>
      ) : null}

      {sheet === "invite" ? (
        <LazySheet open onClose={close} title="Undangan baru">
          <div className={styles.form}>
            <p className={styles.lead}>Salin kode ini sekarang dan kirim ke temanmu. Kode ini tidak akan ditampilkan lagi.</p>
            <p className={styles.token} data-testid="invite-token">{newToken}</p>
            <Button onClick={close}>Selesai</Button>
          </div>
        </LazySheet>
      ) : null}
    </main>
  );
}

export function ProfileClient() {
  return (
    <ToastProvider>
      <Body />
    </ToastProvider>
  );
}
