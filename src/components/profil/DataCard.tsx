"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/client-api";
import { wipeLocal } from "@/lib/data/local";
import { useData } from "@/lib/data/store";
import { entriesToCsv } from "@/lib/domain/csv";
import { todayLocal } from "@/lib/domain/dates";

/** Profil > Data: ekspor CSV di perangkat dan zona berbahaya (PRD 8.5, 8.7). */
export default function DataCard() {
  const d = useData();
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [danger, setDanger] = useState<null | "data" | "akun">(null);

  async function exportCsv() {
    setBusy(true);
    setError(null);
    try {
      const all = await d.fetchAll(); // diunduh sebagai ciphertext lalu didekripsi di sini
      const csv = entriesToCsv(all, d.categories);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `kas-harian-${todayLocal()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({ message: `${all.length} catatan diekspor` });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ekspor gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function wipeData() {
    const r = await api("DELETE", "/api/data", { confirm: "HAPUS" });
    if (!r.ok) return setError(r.error);
    await d.resetAfterWipe();
    setDanger(null);
    toast({ message: "Semua data dihapus" });
  }

  async function deleteAccount() {
    const r = await api("DELETE", "/api/account", { confirm: "HAPUS" });
    if (!r.ok) return setError(r.error);
    await wipeLocal();
    router.replace("/masuk");
    router.refresh();
  }

  return (
    <div className="dc-data-stack">
      <Card>
        <div className="dc-stack">
          <p>Unduh semua catatan sebagai berkas CSV. Data diambil dalam bentuk terenkripsi lalu dibuka di perangkat ini; server tidak pernah memegang teks polosnya.</p>
          <Button variant="secondary" disabled={busy} onClick={exportCsv} data-testid="export-csv">
            {busy ? "Menyiapkan..." : "Ekspor CSV"}
          </Button>
        </div>
      </Card>
      {error && (
        <p className="dc-error" role="alert">
          {error}
        </p>
      )}
      <Card className="dc-danger-zone">
        <div className="dc-stack" data-testid="danger-zone">
          <h3 className="dc-subtitle">Zona berbahaya</h3>
          <p>Tindakan ini tidak bisa dibatalkan.</p>
          <div className="dc-row">
            <Button variant="danger" onClick={() => setDanger("data")} data-testid="wipe-open">
              Hapus semua data
            </Button>
            <Button variant="danger" onClick={() => setDanger("akun")} data-testid="account-open">
              Hapus akun
            </Button>
          </div>
        </div>
      </Card>
      <Sheet open={danger !== null} onClose={() => setDanger(null)} title={danger === "akun" ? "Hapus akun" : "Hapus semua data"}>
        <DangerBody
          description={
            danger === "akun"
              ? "Akun, semua catatan, pengaturan, dan semua perangkat yang masuk akan dihapus permanen dari server."
              : "Semua catatan dan pengaturan (nama, kategori) dihapus permanen dari server. Akun tetap ada."
          }
          onCancel={() => setDanger(null)}
          onConfirm={danger === "akun" ? deleteAccount : wipeData}
        />
      </Sheet>
    </div>
  );
}

function DangerBody({ description, onCancel, onConfirm }: { description: string; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = text === "HAPUS";
  return (
    <div className="dc-stack">
      <p>{description}</p>
      <label className="dc-field">
        <span className="dc-label">Ketik HAPUS untuk melanjutkan</span>
        <input className="dc-input dc-input-plain" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" data-testid="danger-input" />
      </label>
      <div className="dc-row">
        <Button variant="secondary" onClick={onCancel}>
          Batal
        </Button>
        <Button
          variant="danger"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
          data-testid="danger-confirm"
        >
          Hapus permanen
        </Button>
      </div>
    </div>
  );
}
