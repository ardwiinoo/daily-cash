"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { NAME_MAX_LEN } from "@/lib/domain/vault-model";

/** Nama untuk sapaan. Tersimpan terenkripsi di vault (PRD 8.7). */
export default function NameCard() {
  const d = useData();
  const { toast } = useToast();
  const [name, setName] = useState(d.vault.name);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, " ").slice(0, NAME_MAX_LEN);
    setName(clean);
    await d.updateVault((v) => ({ ...v, name: clean }));
    toast({ message: clean ? `Nama disimpan: ${clean}` : "Nama dikosongkan" });
  }

  return (
    <Card>
      <form onSubmit={save} className="dc-stack" autoComplete="off">
        <label className="dc-field">
          <span className="dc-label">Nama untuk sapaan</span>
          <input className="dc-input dc-input-plain" value={name} maxLength={NAME_MAX_LEN} onChange={(e) => setName(e.target.value)} data-testid="name-input" />
        </label>
        <p className="dc-subtitle">Hanya tampil di perangkat Anda. Server menyimpannya terenkripsi sehingga tidak bisa membacanya.</p>
        <Button type="submit" data-testid="name-save">
          Simpan nama
        </Button>
      </form>
    </Card>
  );
}
