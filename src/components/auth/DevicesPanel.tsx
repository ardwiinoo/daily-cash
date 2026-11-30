"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Sheet from "@/components/ui/Sheet";
import Skeleton from "@/components/ui/Skeleton";
import { api } from "@/lib/client-api";
import { wipeLocal } from "@/lib/data/local";
import { useData } from "@/lib/data/store";

type Device = { id: string; deviceLabel: string | null; createdAt: string; lastUsedAt: string; current: boolean };

const fmt = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Profil > Keamanan: perangkat aktif, keluar dari perangkat ini, keluar dari semua perangkat (PRD 6.2). */
export default function DevicesPanel() {
  const router = useRouter();
  const d = useData();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [confirm, setConfirm] = useState<null | "this" | "all">(null);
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

  async function ask(kind: "this" | "all") {
    await d.flush(); // kirim dulu catatan yang tertunda
    setConfirm(kind);
  }

  async function leave(all: boolean) {
    setBusy(true);
    const r = await api("POST", all ? "/api/auth/logout-all" : "/api/auth/logout");
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      setConfirm(null);
      return;
    }
    await wipeLocal(); // kunci, antrean, dan salinan vault di perangkat ini dihapus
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
            {devices.map((x) => (
              <li key={x.id}>
                <strong>{x.deviceLabel ?? "Perangkat"}</strong>
                {x.current && <span className="dc-tag"> perangkat ini</span>}
                <div className="dc-label">Terakhir dipakai {fmt(x.lastUsedAt)}</div>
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
        <Button variant="secondary" disabled={busy} onClick={() => ask("this")}>
          Keluar dari perangkat ini
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => ask("all")}>
          Keluar dari semua perangkat
        </Button>
      </div>
      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === "all" ? "Keluar dari semua perangkat?" : "Keluar dari perangkat ini?"}>
        {confirm === "all" ? <p>Semua perangkat, termasuk ini, akan keluar. Anda perlu memasukkan 12 kata lagi untuk masuk.</p> : <p>Kunci di perangkat ini dihapus. Anda perlu memasukkan 12 kata lagi untuk masuk.</p>}
        {d.pendingCount > 0 && (
          <p className="dc-alert" role="alert" data-testid="logout-pending-warning">
            {d.pendingCount} catatan belum tersinkron (perangkat offline). Jika keluar sekarang, catatan itu hilang.
          </p>
        )}
        <div className="dc-row">
          <Button variant="secondary" onClick={() => setConfirm(null)}>
            Batal
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => leave(confirm === "all")} data-testid="logout-confirm">
            {confirm === "all" ? "Keluar semua" : "Keluar"}
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
