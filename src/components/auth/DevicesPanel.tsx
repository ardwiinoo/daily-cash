"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Sheet from "@/components/ui/Sheet";
import Skeleton from "@/components/ui/Skeleton";
import { api } from "@/lib/client-api";
import { clearAccount } from "@/lib/crypto/keystore";

type Device = { id: string; deviceLabel: string | null; createdAt: string; lastUsedAt: string; current: boolean };

const fmt = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Profil > Keamanan: perangkat aktif, keluar dari perangkat ini, keluar dari semua perangkat (PRD 6.2). */
export default function DevicesPanel() {
  const router = useRouter();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ sessions: Device[] }>("GET", "/api/auth/sessions");
    if (r.ok) setDevices(r.data.sessions);
    else setError(r.error);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function leave(all: boolean) {
    setBusy(true);
    const r = await api("POST", all ? "/api/auth/logout-all" : "/api/auth/logout");
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      setConfirmAll(false);
      return;
    }
    await clearAccount().catch(() => {}); // hapus kunci dari perangkat ini
    router.replace("/masuk");
    router.refresh();
  }

  return (
    <section className="dc-stack" aria-labelledby="keamanan">
      <h2 id="keamanan" className="dc-subtitle">
        Perangkat aktif
      </h2>
      <Card>
        {devices === null ? (
          <div className="dc-stack" aria-busy="true">
            <Skeleton height="1.5rem" />
            <Skeleton width="60%" height="1.5rem" />
          </div>
        ) : (
          <ul className="dc-list" data-testid="devices">
            {devices.map((d) => (
              <li key={d.id}>
                <strong>{d.deviceLabel ?? "Perangkat"}</strong>
                {d.current && <span className="dc-tag"> perangkat ini</span>}
                <div className="dc-label">Terakhir dipakai {fmt(d.lastUsedAt)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {error && (
        <p className="dc-error" role="alert">
          {error}
        </p>
      )}
      <div className="dc-row">
        <Button variant="secondary" disabled={busy} onClick={() => leave(false)}>
          Keluar dari perangkat ini
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => setConfirmAll(true)}>
          Keluar dari semua perangkat
        </Button>
      </div>
      <Sheet open={confirmAll} onClose={() => setConfirmAll(false)} title="Keluar dari semua perangkat?">
        <p>Semua perangkat, termasuk ini, akan keluar. Anda perlu memasukkan 12 kata lagi untuk masuk.</p>
        <div className="dc-row">
          <Button variant="secondary" onClick={() => setConfirmAll(false)}>
            Batal
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => leave(true)}>
            Keluar semua
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
