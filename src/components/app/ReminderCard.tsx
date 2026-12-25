"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { disableDevice, enableDevice, pushSupported, thisDeviceKey } from "@/lib/client/push";
import { hasDay } from "@/lib/domain/reminders";
import { timed } from "@/lib/client/timed";
import { useApp } from "./AppProvider";
import { ReminderShapes } from "./SkeletonParts";
import styles from "./app.module.css";

type Device = { id: string; key: string; device_label: string | null; created_at: string };
type State = { enabled: boolean; time: string; days: number; configured: boolean; public_key: string | null; max_devices: number; devices: Device[] };

const DAYS = [
  ["Min", "Minggu"],
  ["Sen", "Senin"],
  ["Sel", "Selasa"],
  ["Rab", "Rabu"],
  ["Kam", "Kamis"],
  ["Jum", "Jumat"],
  ["Sab", "Sabtu"],
] as const;

/** Daily reminder settings and this device's push subscription. Loaded lazily from Profil. */
export function ReminderCard() {
  const app = useApp();
  const toast = useToast();
  const [s, setS] = useState<State | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const [time, setTime] = useState("20:00");
  const [days, setDays] = useState(127);
  const [enabled, setEnabled] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = pushSupported();

  const load = useCallback(async () => {
    const r = await timed(api)<State>("GET", "/api/reminders");
    if (!r.ok) return setNote("Belum bisa memuat pengaturan pengingat. Coba lagi sebentar lagi ya.");
    setS(r.data);
    setEnabled(r.data.enabled);
    setTime(r.data.time);
    setDays(r.data.days);
    setMine(await thisDeviceKey());
  }, []);

  useEffect(() => {
    // Loads the settings once the card mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    setNote("");
    if (days === 0) return setNote("Pilih setidaknya satu hari.");
    setBusy(true);
    const r = await api("PUT", "/api/reminders", { enabled, time, days, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    setBusy(false);
    if (!r.ok) return setNote(r.status === 0 ? "Butuh koneksi untuk menyimpan pengingat. Coba lagi saat online ya." : "Belum berhasil menyimpan. Periksa jam dan harinya ya.");
    toast("Pengingat tersimpan.");
    await load();
  }

  async function turnOnDevice() {
    if (!s?.public_key) return;
    setNote("");
    setBusy(true);
    const r = await enableDevice(s.public_key);
    setBusy(false);
    if (r === "ok") {
      toast("Perangkat ini sudah aktif.");
      return load();
    }
    setNote(
      r === "denied"
        ? "Izin notifikasi belum diberikan. Kamu bisa mengizinkannya lewat pengaturan situs di peramban, lalu coba lagi."
        : r === "unsupported"
          ? "Peramban ini belum mendukung notifikasi."
          : r === "network"
            ? "Butuh koneksi untuk mengaktifkan perangkat. Coba lagi saat online ya."
            : s.devices.length >= s.max_devices
              ? `Perangkat sudah mencapai batas ${s.max_devices}. Matikan salah satu dulu.`
              : "Belum berhasil mengaktifkan perangkat ini. Coba lagi ya.",
    );
  }

  async function turnOffDevice() {
    setBusy(true);
    const ok = await disableDevice();
    setBusy(false);
    if (!ok) return setNote("Belum berhasil mematikan perangkat ini. Pastikan online lalu coba lagi.");
    toast("Perangkat ini dimatikan.");
    await load();
  }

  async function test() {
    setNote("");
    setBusy(true);
    const r = await api<{ sent: number; failed: number }>("POST", "/api/push/test");
    setBusy(false);
    if (r.ok) return toast(r.data.sent > 0 ? "Tes terkirim. Cek notifikasimu." : "Tes belum sampai ke perangkat. Coba aktifkan ulang perangkatnya.");
    if (r.status === 409) return setNote("Aktifkan satu perangkat dulu, baru kirim tes.");
    if (r.status === 429) return setNote("Tes sudah beberapa kali dikirim. Coba lagi nanti ya.");
    setNote(r.status === 0 ? "Butuh koneksi untuk mengirim tes." : "Belum berhasil mengirim tes.");
  }

  const here = s !== null && mine !== null && s.devices.some((d) => d.key === mine);
  const iphone = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);

  return (
    <section className={styles.col} aria-labelledby="reminder-h">
      <h2 id="reminder-h" className={styles.heading}>Pengingat harian</h2>
      {s === null ? (
        note ? <div className={styles.row}><Button variant="secondary" onClick={() => { setNote(""); void load(); }}>Coba lagi</Button></div> : <ReminderShapes />
      ) : !s.configured ? (
        <p className={styles.muted}>Pengingat belum aktif di server ini. Nanti akan muncul di sini begitu sudah siap.</p>
      ) : (
        <>
          <p className={styles.muted}>Satu notifikasi lembut sehari, tanpa nominal atau data apa pun. Tidak dikirim bila hari itu kamu sudah mencatat.</p>
          <label className={styles.pick}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>Nyalakan pengingat harian</span>
          </label>
          <Field label="Jam pengingat" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          <div role="group" aria-label="Hari pengingat" className={styles.row}>
            {DAYS.map(([short, full], i) => (
              <span key={short} title={full}>
                <Chip pressed={hasDay(days, i)} onClick={() => setDays((d) => d ^ (1 << i))} tone="lavender">
                  <span aria-hidden="true">{short}</span>
                  <span className={styles.sr}>{full}</span>
                </Chip>
              </span>
            ))}
          </div>
          <div className={styles.row}>
            <Button onClick={save} disabled={busy}>Simpan pengingat</Button>
          </div>

          <h3 className={styles.heading}>Notifikasi di sini</h3>
          {!supported ? (
            <p className={styles.muted}>Peramban ini belum mendukung notifikasi.{iphone ? " Di iPhone, pasang dulu aplikasinya ke layar utama lewat menu Bagikan." : ""}</p>
          ) : (
            <div className={styles.row}>
              {here ? <Button variant="secondary" onClick={turnOffDevice} disabled={busy}>Matikan di perangkat ini</Button> : <Button variant="secondary" onClick={turnOnDevice} disabled={busy}>Aktifkan di perangkat ini</Button>}
              <Button variant="ghost" onClick={test} disabled={busy || s.devices.length === 0}>Kirim tes</Button>
            </div>
          )}
          {iphone ? <p className={styles.muted}>Di iPhone, notifikasi hanya bisa jalan bila aplikasi sudah dipasang ke layar utama.</p> : null}
          {s.devices.length > 0 ? (
            <ul className={styles.list} aria-label="Perangkat yang aktif">
              {s.devices.map((d) => (
                <li key={d.id}>{d.device_label ?? "Perangkat"}{d.key === mine ? " (ini)" : ""}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>Belum ada perangkat yang aktif.</p>
          )}
        </>
      )}
      {note ? <p role="alert" className={styles.error}>{note}</p> : null}
      {app.online ? null : <p className={styles.notice}>Kamu sedang offline. Pengaturan butuh koneksi.</p>}
    </section>
  );
}
