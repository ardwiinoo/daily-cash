"use client";

import { useCallback, useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/client-api";

type Sub = { id: string; endpoint: string; deviceLabel: string | null; createdAt: string };
type Settings = { enabled: boolean; timeLocal: string; days: number; tz: string; vapidPublicKey: string | null; subscriptions: Sub[] };

const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const FULL_DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

function keyToBytes(b64u: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const raw = atob((b64u + pad).replaceAll("-", "+").replaceAll("_", "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type Support = "checking" | "ok" | "ios-install" | "unsupported";

function detectSupport(): Support {
  const hasAll = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (hasAll) return "ok";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return ios && !standalone ? "ios-install" : "unsupported";
}

/** Profil > Pengingat (PRD 10): Web Push (VAPID) lewat service worker. Izin hanya diminta setelah pengguna mengetuk "Aktifkan". */
export default function ReminderSettings() {
  const { toast } = useToast();
  const [support, setSupport] = useState<Support>("checking");
  const [perm, setPerm] = useState<NotificationPermission>("default");
  const [s, setS] = useState<Settings | null>(null);
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  const [time, setTime] = useState("20:00");
  const [days, setDays] = useState(127);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<Settings>("GET", "/api/reminder");
    if (!r.ok) return setError(r.error);
    setS(r.data);
    setTime(r.data.timeLocal);
    setDays(r.data.days);
  }, []);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    const sup = detectSupport();
    setSupport(sup);
    if (sup === "ok") {
      setPerm(Notification.permission);
      navigator.serviceWorker.getRegistration().then(async (reg) => {
        const sub = await reg?.pushManager.getSubscription();
        setThisEndpoint(sub?.endpoint ?? null);
      }).catch(() => undefined);
    }
    void load();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [load]);

  const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const subscribedHere = !!thisEndpoint && !!s?.subscriptions.some((x) => x.endpoint === thisEndpoint);

  async function ready(): Promise<ServiceWorkerRegistration> {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("sw")), 8000))]).catch(() => null);
    if (!reg) throw new Error("Service worker belum aktif. Muat ulang halaman lalu coba lagi.");
    return reg;
  }

  async function enable() {
    if (!s?.vapidPublicKey) return;
    setBusy(true);
    setError(null);
    try {
      const p = await Notification.requestPermission(); // hanya setelah pengguna mengetuk tombol
      setPerm(p);
      if (p !== "granted") return;
      const reg = await ready();
      const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(s.vapidPublicKey!) });
      let sub = (await reg.pushManager.getSubscription()) ?? (await subscribe());
      const post = (x: PushSubscription) => {
        const j = x.toJSON();
        return api("POST", "/api/push/subscribe", { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth });
      };
      let res = await post(sub);
      if (!res.ok && res.status === 409) {
        // alamat ini masih terdaftar atas akun lain di peramban yang sama: buat langganan baru
        await sub.unsubscribe();
        sub = await subscribe();
        res = await post(sub);
      }
      if (!res.ok) throw new Error(res.error);
      const put = await api("PUT", "/api/reminder", { enabled: true, timeLocal: time, days, tz: tz() });
      if (!put.ok) throw new Error(put.error);
      setThisEndpoint(sub.endpoint);
      await load();
      toast({ message: "Pengingat diaktifkan di perangkat ini" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengaktifkan pengingat.");
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!s) return;
    setBusy(true);
    setError(null);
    const r = await api("PUT", "/api/reminder", { enabled: s.enabled && days > 0, timeLocal: time, days, tz: tz() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    await load();
    toast({ message: `Pengingat disimpan: ${time}` });
  }

  async function setEnabled(enabled: boolean) {
    setBusy(true);
    setError(null);
    const r = await api("PUT", "/api/reminder", { enabled, timeLocal: time, days: days || 127, tz: tz() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    await load();
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    const r = await api<{ sent: number; removed: number; failed: number }>("POST", "/api/push/test");
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.data.sent > 0) toast({ message: "Tes terkirim. Notifikasi muncul sebentar lagi (bisa tertunda oleh sistem)." });
    else setError("Tes tidak sampai. Perangkat yang tidak aktif lagi dihapus; aktifkan ulang pengingat.");
    await load();
  }

  async function disableHere() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api("DELETE", "/api/push/subscribe", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setThisEndpoint(null);
      const others = (s?.subscriptions.length ?? 0) - 1;
      if (others <= 0) await api("PUT", "/api/reminder", { enabled: false, timeLocal: time, days: days || 127, tz: tz() });
      await load();
      toast({ message: "Pengingat dimatikan di perangkat ini" });
    } catch {
      setError("Gagal mematikan pengingat.");
    } finally {
      setBusy(false);
    }
  }

  // Server tanpa VAPID: bukan galat. Sembunyikan semua kontrol jadwal dan cukup satu kalimat netral.
  if (s && !s.vapidPublicKey) {
    return (
      <p className="dc-muted" data-testid="reminder-unconfigured">
        Pengingat harian belum tersedia di server ini.
      </p>
    );
  }

  return (
    <div className="dc-stack" data-testid="reminder">
      <Card>
        <div className="dc-stack" data-testid="reminder-about">
          <p>
            Pengingat harian mengirim satu notifikasi pada jam pilihan Anda: <strong>&ldquo;Kas Harian: sudah catat pengeluaran hari ini?&rdquo;</strong> Notifikasi dilewati bila hari itu sudah ada catatan. Isinya selalu umum, tanpa nama atau nominal.
          </p>
          <ul className="dc-list">
            <li>
              <strong>iPhone/iPad:</strong> notifikasi hanya bekerja bila Kas Harian sudah dipasang ke layar utama (Bagikan, lalu Tambah ke Layar Utama), iOS 16.4 ke atas.
            </li>
            <li>Notifikasi dikirim lewat layanan push Google atau Apple (muatannya terenkripsi sesuai standar Web Push; isinya tetap umum).</li>
            <li>Notifikasi bisa tertunda atau ditahan oleh mode hemat daya. Jam yang dipilih bukan jaminan tepat sampai ke menit.</li>
          </ul>
        </div>
      </Card>

      {support === "ios-install" && (
        <p className="dc-alert" role="note" data-testid="reminder-ios">
          Peramban ini belum bisa menerima notifikasi. Di iPhone/iPad, pasang Kas Harian ke layar utama dulu (Bagikan, lalu Tambah ke Layar Utama), buka dari ikonnya, lalu kembali ke sini.
        </p>
      )}
      {support === "unsupported" && (
        <p className="dc-alert" role="note" data-testid="reminder-unsupported">
          Peramban atau perangkat ini tidak mendukung notifikasi push.
        </p>
      )}
      {support === "ok" && perm === "denied" && (
        <p className="dc-alert" role="note" data-testid="reminder-denied">
          Izin notifikasi ditolak untuk situs ini. Untuk mengaktifkannya lagi: buka pengaturan situs di peramban (ikon gembok di kolom alamat, atau Pengaturan, Notifikasi), ubah Kas Harian menjadi Izinkan, lalu muat ulang halaman.
        </p>
      )}

      {support === "ok" && s?.vapidPublicKey && perm !== "denied" && !subscribedHere && (
        <Card>
          <div className="dc-stack">
            <p>Izin notifikasi baru diminta setelah Anda mengetuk tombol di bawah.</p>
            <Button onClick={enable} disabled={busy} data-testid="reminder-enable">
              Aktifkan pengingat
            </Button>
          </div>
        </Card>
      )}

      {s && subscribedHere && (
        <Card>
          <form onSubmit={save} className="dc-stack" data-testid="reminder-form">
            <div className="dc-between">
              <span>Pengingat harian</span>
              <Button variant={s.enabled ? "primary" : "secondary"} aria-pressed={s.enabled} onClick={() => void setEnabled(!s.enabled)} disabled={busy} data-testid="reminder-toggle">
                {s.enabled ? "Nyala" : "Mati"}
              </Button>
            </div>
            <label className="dc-field">
              <span className="dc-label">Jam (zona waktu {s.tz})</span>
              <input className="dc-input dc-input-plain" type="time" value={time} onChange={(e) => setTime(e.target.value)} required data-testid="reminder-time" />
            </label>
            <div className="dc-field">
              <span className="dc-label">Hari</span>
              <div className="dc-chips" role="group" aria-label="Hari pengingat">
                {DAYS.map((d, i) => (
                  <Chip key={d} color="lavender" active={(days & (1 << i)) !== 0} aria-label={FULL_DAYS[i]} onClick={() => setDays((x) => x ^ (1 << i))} data-testid={`day-${i}`}>
                    {d}
                  </Chip>
                ))}
              </div>
            </div>
            {days === 0 && <p className="dc-label">Pilih minimal satu hari agar pengingat berjalan.</p>}
            <div className="dc-row">
              <Button type="submit" disabled={busy} data-testid="reminder-save">
                Simpan
              </Button>
              <Button variant="secondary" onClick={sendTest} disabled={busy} data-testid="reminder-test">
                Kirim tes
              </Button>
              <Button variant="danger" onClick={disableHere} disabled={busy} data-testid="reminder-off-here">
                Matikan di perangkat ini
              </Button>
            </div>
          </form>
        </Card>
      )}

      {s && s.subscriptions.length > 0 && (
        <p className="dc-subtitle" data-testid="reminder-devices">
          Perangkat dengan pengingat: {s.subscriptions.map((x) => x.deviceLabel ?? "Perangkat").join(", ")}
        </p>
      )}
      {error && (
        <p className="dc-error" role="alert" data-testid="reminder-error">
          {error}
        </p>
      )}
    </div>
  );
}
