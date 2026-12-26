"use client";

import { nowDate } from "@/lib/client/clock";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/components/auth/auth.module.css";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import dynamic from "next/dynamic";
import { useApp } from "@/components/app/AppProvider";
import { DeviceRows, ReminderShapes } from "@/components/app/SkeletonParts";
import { ScanCard } from "@/components/app/ScanCard";
import { useGuide } from "@/components/app/useGuide";
import appStyles from "@/components/app/app.module.css";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { forgetKey, signOut } from "@/lib/client/leave";
import { toSignIn, toSignUp } from "@/lib/client/navigate";
import { erase } from "@/lib/client/erase";
import { timed } from "@/lib/client/timed";
import { todayLocal } from "@/lib/domain/dates";
import { withGuideSeen } from "@/lib/domain/guide";

const ProfileSheets = dynamic(() => import("./ProfileSheets").then((m) => m.ProfileSheets), { ssr: false });
const ReminderCard = dynamic(() => import("@/components/app/ReminderCard").then((m) => m.ReminderCard), { ssr: false, loading: () => <section className={appStyles.col} aria-busy="true"><ReminderShapes /></section> });
const ImportSheet = dynamic(() => import("@/components/app/ImportSheet").then((m) => m.ImportSheet), { ssr: false });
const CategorySheet = dynamic(() => import("@/components/app/CategorySheet").then((m) => m.CategorySheet), { ssr: false });

const read = timed(api);

type Device = { id: string; device_label: string; created_at: string; last_used_at: string; current: boolean };
type Invite = { created_at: string; expires_at: string; used: boolean };
type Sheet = null | "data" | "account" | "invite" | "cat" | "import";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Profil: name, data, reminders, devices, invites, and deletion. */
export function ProfileBody() {
  const router = useRouter();
  const toast = useToast();
  const app = useApp();
  const [name, setName] = useState("");
  const [exporting, setExporting] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);
  const guide = useGuide();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState("");
  const [newToken, setNewToken] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([read<{ is_owner: boolean }>("GET", "/api/auth/session"), read<{ sessions: Device[] }>("GET", "/api/sessions")]);
    if (!s.ok && s.status === 401) {
      router.replace("/masuk");
      return;
    }
    setFailed(!s.ok || !d.ok);
    if (d.ok) setDevices(d.data.sessions);
    if (!s.ok) return;
    setIsOwner(s.data.is_owner);
    if (s.data.is_owner) {
      const i = await read<{ invites: Invite[] }>("GET", "/api/invites");
      if (i.ok) setInvites(i.data.invites);
    }
  }, [router]);

  useEffect(() => {
    // Initial fetch on mount; setState runs after the awaited responses.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    // Shows the saved name once the vault has loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(app.vault?.name ?? "");
  }, [app.vault?.name]);

  async function saveName() {
    const r = await app.changeVault((v) => ({ ok: true, value: { ...v, name: name.trim().slice(0, 30) } }));
    toast(r.ok ? "Nama tersimpan." : "Butuh koneksi untuk menyimpan nama. Coba lagi saat online ya.");
  }

  async function exportCsv() {
    if (!app.ctx) return;
    setExporting(true);
    const [{ loadAll }, { buildCsv }] = await Promise.all([import("@/lib/client/entries"), import("@/lib/domain/csv")]);
    const r = await loadAll(app.ctx, await app.store.all());
    setExporting(false);
    if (!r.ok) return toast("Butuh koneksi untuk mengekspor. Coba lagi saat online ya.");
    const { text, skipped } = buildCsv(r.entries, app.vault?.categories ?? []);
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `kas-harian-${todayLocal(nowDate())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(skipped > 0 ? `${skipped} catatan tidak bisa dibuka dan tidak ikut diekspor.` : "Ekspor selesai.");
  }

  const close = () => {
    setSheet(null);
    setConfirm("");
    setNewToken("");
  };

  async function leave(everywhere: boolean) {
    setBusy(true);
    await signOut(everywhere);
    toSignIn();
  }

  async function revoke(id: string) {
    const r = await api("DELETE", `/api/sessions/${id}`);
    toast(r.ok ? "Perangkat dikeluarkan." : "Belum berhasil. Coba lagi ya.");
    await load();
  }

  async function wipe(kind: "data" | "account") {
    setBusy(true);
    const r = await erase(api, app.store, kind);
    setBusy(false);
    if (!r.ok) {
      toast("Belum berhasil. Coba lagi ya.");
      return;
    }
    close();
    if (kind === "account") {
      await forgetKey();
      toSignUp();
    } else {
      await app.changeVault((v) => ({ ok: true, value: withGuideSeen(v) })); // a fresh start: default categories again, but not the guide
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
    <main className={`${appStyles.page} ${appStyles.enter}`}>
      <h1 className={appStyles.title}>Profil</h1>

      <section className={appStyles.col} aria-labelledby="me-h">
        <h2 id="me-h" className={appStyles.heading}>Tentang kamu</h2>
        <Field label="Namamu" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} hint="Dipakai untuk sapaan di halaman Catat. Boleh kosong." autoComplete="off" />
        <div className={appStyles.row}>
          <Button onClick={saveName} disabled={name.trim() === (app.vault?.name ?? "")}>Simpan nama</Button>
        </div>
      </section>

      <section className={appStyles.col} aria-labelledby="data-h">
        <h2 id="data-h" className={appStyles.heading}>Data dan bantuan</h2>
        <div className={appStyles.card}>
          <MenuRow onClick={() => setSheet("cat")}>Kelola kategori</MenuRow>
          <MenuRow onClick={exportCsv} disabled={exporting}>Ekspor CSV</MenuRow>
          <MenuRow onClick={() => setSheet("import")}>Impor CSV</MenuRow>
          <MenuRow onClick={guide.open}>Lihat panduan</MenuRow>
        </div>
        <p className={appStyles.muted}>File CSV dibuat di perangkatmu dan isinya tidak terenkripsi. Simpan di tempat yang aman.</p>
      </section>

      <ReminderCard />

      {app.scan ? <ScanCard /> : null}

      <section className={appStyles.col} aria-labelledby="devices-h">
        <h2 id="devices-h" className={appStyles.heading}>Perangkat aktif</h2>
        {devices === null && !failed ? <DeviceRows /> : null}
        {failed ? (
          <div className={appStyles.col}>
            <p role="alert" className={appStyles.error}>Belum bisa memuat daftar perangkat. Coba lagi sebentar lagi ya.</p>
            <div className={appStyles.row}><Button variant="secondary" onClick={() => { setFailed(false); void load(); }}>Coba lagi</Button></div>
          </div>
        ) : null}
        {devices && devices.length > 0 ? <ul className={appStyles.card}>
          {devices.map((d) => (
            <li key={d.id} className={appStyles.cardRow}>
              <div className={appStyles.grow}>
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
        </ul> : null}
        <div className={appStyles.row}>
          <Button variant="secondary" onClick={() => leave(false)} disabled={busy}>Keluar</Button>
          <Button variant="secondary" onClick={() => leave(true)} disabled={busy}>Keluar dari semua perangkat</Button>
        </div>
      </section>

      {isOwner ? (
        <section className={appStyles.col} aria-labelledby="invites-h">
          <h2 id="invites-h" className={appStyles.heading}>Undangan</h2>
          <p className={appStyles.muted}>Kode undangan berlaku 7 hari dan hanya bisa dipakai sekali.</p>
          {invites.length > 0 ? <ul className={appStyles.card}>
            {invites.map((i, n) => (
              <li key={n} className={appStyles.cardRow}>
                <span>Berlaku sampai {fmt(i.expires_at)}</span>
                <span className={styles.meta}>{i.used ? "Sudah dipakai" : "Belum dipakai"}</span>
              </li>
            ))}
          </ul> : null}
          <div className={appStyles.row}><Button onClick={makeInvite} busy={busy}>Buat undangan</Button></div>
        </section>
      ) : null}

      <section className={appStyles.col} aria-labelledby="limits-h">
        <h2 id="limits-h" className={appStyles.heading}>Tentang privasimu</h2>
        <p className={styles.notice}>
          Isi catatanmu dienkripsi di perangkat, server hanya menyimpan data acak.
        </p>
        <p className={styles.notice}>Kalau frasa hilang, data tidak bisa dipulihkan oleh siapa pun.</p>
      </section>

      <section className={appStyles.col} aria-labelledby="danger-h">
        <h2 id="danger-h" className={appStyles.heading}>Hapus</h2>
        <div className={appStyles.row}>
          <Button variant="danger" onClick={() => setSheet("data")}>Hapus semua data</Button>
          <Button variant="danger" onClick={() => setSheet("account")}>Hapus akun</Button>
        </div>
      </section>

      {guide.sheet}
      {sheet === "cat" ? <CategorySheet onClose={close} /> : null}
      {sheet === "import" ? <ImportSheet onClose={close} /> : null}
      {sheet && sheet !== "cat" && sheet !== "import" ? (
        <ProfileSheets sheet={sheet} confirm={confirm} setConfirm={setConfirm} busy={busy} newToken={newToken} onClose={close} onWipe={wipe} />
      ) : null}
    </main>
  );
}

function MenuRow({ children, onClick, disabled }: { children: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={appStyles.entry} onClick={onClick} disabled={disabled}>
      {children}
      <Icon name="right" className={appStyles.icon} />
    </button>
  );
}
