"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import Chip from "@/components/ui/Chip";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { activeCategories, categoryById } from "@/lib/domain/categories";
import { currentMonth, formatShortDate, isValidDate, todayLocal } from "@/lib/domain/dates";
import { formatRupiah, parseAmount } from "@/lib/domain/money";
import { SUBS_MAX, SUB_NAME_MAX, type Cycle, type Subscription } from "@/lib/domain/subscriptions";
import { nextCharge } from "@/lib/domain/subscriptions-view";

export type SubTarget = { kind: "new" } | { kind: "sub"; id: string };
type Mode = "detail" | "form" | "end" | "delete";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function yesterday(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const t = new Date(y, m - 1, d - 1);
  return todayLocal(t);
}

/** Satu sheet untuk semua aksi langganan: tambah, ubah, detail, berhenti, hapus. */
export default function SubSheets({ target, onClose }: { target: SubTarget; onClose: () => void }) {
  const d = useData();
  const sub = target.kind === "sub" ? d.vault.subs.find((s) => s.id === target.id) : undefined;
  const [mode, setMode] = useState<Mode>(target.kind === "new" ? "form" : "detail");
  if (target.kind === "sub" && !sub) return null; // sudah dihapus

  const title = mode === "form" ? (sub ? "Ubah langganan" : "Langganan baru") : mode === "end" ? "Berhenti langganan?" : mode === "delete" ? "Hapus langganan?" : (sub?.nama ?? "Langganan");
  return (
    <Sheet open onClose={onClose} title={title}>
      {mode === "form" && <SubForm sub={sub} onDone={onClose} onCancel={() => (sub ? setMode("detail") : onClose())} />}
      {mode === "detail" && sub && <SubDetail sub={sub} onMode={setMode} onClose={onClose} />}
      {mode === "end" && sub && <EndBody sub={sub} onBack={() => setMode("detail")} onDone={onClose} />}
      {mode === "delete" && sub && <DeleteBody sub={sub} onBack={() => setMode("detail")} onDone={onClose} />}
    </Sheet>
  );
}

function SubDetail({ sub, onMode, onClose }: { sub: Subscription; onMode: (m: Mode) => void; onClose: () => void }) {
  const d = useData();
  const { toast } = useToast();
  const today = todayLocal();
  const cat = categoryById(d.categories, sub.cat);
  const next = nextCharge(sub, today);

  function resubscribe() {
    const fresh: Subscription = { ...sub, id: crypto.randomUUID(), status: "active", until: undefined, start: today };
    void d.updateVault((v) => ({ ...v, subs: [...v.subs, fresh].slice(0, SUBS_MAX) }));
    toast({ message: `${sub.nama} aktif lagi` });
    onClose();
  }

  return (
    <div className="dc-sub-detail" data-testid="sub-detail">
      <div className="dc-sub-fact">
        <span className="dc-muted">Nominal</span>
        <strong>
          {formatRupiah(sub.amt)} / {sub.cycle === "yearly" ? "tahun" : "bulan"}
        </strong>
      </div>
      <div className="dc-sub-fact">
        <span className="dc-muted">Ditagih</span>
        <strong>{sub.cycle === "yearly" ? `Tiap ${sub.day} ${MONTHS[sub.month - 1]}` : `Tiap tanggal ${sub.day}`}</strong>
      </div>
      <div className="dc-sub-fact">
        <span className="dc-muted">Kategori</span>
        <strong>
          {cat?.ikon} {cat?.nama ?? "Tanpa kategori"}
        </strong>
      </div>
      <div className="dc-sub-fact">
        <span className="dc-muted">{sub.status === "active" ? "Tagihan berikutnya" : "Status"}</span>
        <strong data-testid="sub-detail-next">{sub.status === "active" ? (next ? formatShortDate(next) : "-") : `Berhenti ${sub.until ? formatShortDate(sub.until) : ""}`}</strong>
      </div>
      <div className="dc-menu-list">
        {sub.status === "active" ? (
          <>
            <Button variant="secondary" onClick={() => onMode("form")} data-testid="sub-edit">
              Ubah
            </Button>
            <Button variant="danger" onClick={() => onMode("end")} data-testid="sub-end">
              Berhenti langganan
            </Button>
          </>
        ) : (
          <>
            <Button onClick={resubscribe} data-testid="sub-resub">
              Langganan lagi
            </Button>
            <Button variant="danger" onClick={() => onMode("delete")} data-testid="sub-delete">
              Hapus dari daftar
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function EndBody({ sub, onBack, onDone }: { sub: Subscription; onBack: () => void; onDone: () => void }) {
  const d = useData();
  const { toast } = useToast();
  function end() {
    const until = todayLocal();
    void d.updateVault((v) => ({ ...v, subs: v.subs.map((s) => (s.id === sub.id ? { ...s, status: "ended" as const, until } : s)) }));
    toast({ message: `Berhenti langganan ${sub.nama}` });
    onDone();
  }
  return (
    <div className="dc-stack" data-testid="sub-end-confirm">
      <p>
        Tagihan {sub.nama} setelah hari ini tidak dihitung lagi. Tagihan yang sudah terpotong tetap ada di catatan bulanan. Anda bisa berlangganan lagi kapan saja.
      </p>
      <div className="dc-row">
        <Button variant="secondary" onClick={onBack}>
          Batal
        </Button>
        <Button variant="danger" onClick={end} data-testid="sub-end-yes">
          Ya, berhenti
        </Button>
      </div>
    </div>
  );
}

function DeleteBody({ sub, onBack, onDone }: { sub: Subscription; onBack: () => void; onDone: () => void }) {
  const d = useData();
  const { toast } = useToast();
  function del() {
    void d.updateVault((v) => ({ ...v, subs: v.subs.filter((s) => s.id !== sub.id) }));
    toast({ message: `${sub.nama} dihapus dari daftar` });
    onDone();
  }
  return (
    <div className="dc-stack" data-testid="sub-delete-confirm">
      <p>Hapus {sub.nama} dari daftar? Tagihan lamanya juga hilang dari catatan bulanan (saldo bulan-bulan itu akan naik). Jika hanya berhenti, biarkan di daftar Berhenti.</p>
      <div className="dc-row">
        <Button variant="secondary" onClick={onBack}>
          Batal
        </Button>
        <Button variant="danger" onClick={del} data-testid="sub-delete-yes">
          Ya, hapus
        </Button>
      </div>
    </div>
  );
}

function SubForm({ sub, onDone, onCancel }: { sub?: Subscription; onDone: () => void; onCancel: () => void }) {
  const d = useData();
  const { toast } = useToast();
  const today = todayLocal();
  const cats = activeCategories(d.categories, "out");
  const [nama, setNama] = useState(sub?.nama ?? "");
  const [amt, setAmt] = useState(sub?.amt ?? 0);
  const [cycle, setCycle] = useState<Cycle>(sub?.cycle ?? "monthly");
  const [day, setDay] = useState(sub?.day ?? Number(today.slice(8, 10)));
  const [month, setMonth] = useState(sub?.month ?? Number(today.slice(5, 7)));
  const [cat, setCat] = useState(sub?.cat ?? (cats.find((c) => c.id === "out-tagihan") ?? cats[0])?.id ?? "out-tagihan");
  const [start, setStart] = useState(sub?.start ?? `${currentMonth()}-01`);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = nama.trim();
    if (!n) return setError("Isi nama langganan.");
    if (amt <= 0) return setError("Isi nominalnya.");
    if (!isValidDate(start)) return setError("Tanggal mulai tidak valid.");
    if (!sub && d.vault.subs.length >= SUBS_MAX) return setError("Daftar langganan sudah penuh.");
    const base: Subscription = { id: sub?.id ?? crypto.randomUUID(), nama: n.slice(0, SUB_NAME_MAX), amt, cycle, day, month, start, status: "active", cat };
    if (!sub) {
      void d.updateVault((v) => ({ ...v, subs: [...v.subs, base] }));
      toast({ message: `${base.nama} ditambahkan` });
    } else if (amt !== sub.amt && sub.start < today) {
      // harga berubah: tagihan lama tetap dengan nominal lama; nominal baru berlaku mulai hari ini
      const old = { ...sub, status: "ended" as const, until: yesterday(today) };
      const fresh = { ...base, id: crypto.randomUUID(), start: today };
      void d.updateVault((v) => ({ ...v, subs: [...v.subs.map((s) => (s.id === sub.id ? old : s)), fresh].slice(0, SUBS_MAX) }));
      toast({ message: "Nominal baru berlaku mulai hari ini" });
    } else {
      void d.updateVault((v) => ({ ...v, subs: v.subs.map((s) => (s.id === sub.id ? base : s)) }));
      toast({ message: "Langganan diperbarui" });
    }
    onDone();
  }

  return (
    <form className="dc-stack" onSubmit={submit} data-testid="sub-form">
      <label className="dc-field">
        <span className="dc-label">Nama</span>
        <input className="dc-input dc-input-plain" value={nama} maxLength={SUB_NAME_MAX} onChange={(e) => setNama(e.target.value)} placeholder="mis. Netflix" autoComplete="off" data-testid="sub-name" />
      </label>
      <label className="dc-field">
        <span className="dc-label">Nominal per tagihan (Rp)</span>
        <input
          className="dc-input dc-input-plain"
          inputMode="numeric"
          value={amt ? amt.toLocaleString("id-ID") : ""}
          onChange={(e) => setAmt(parseAmount(e.target.value))}
          placeholder="54.000"
          autoComplete="off"
          data-testid="sub-amount"
        />
        {sub && sub.start < today && <span className="dc-label">Jika nominal diubah, nominal baru berlaku mulai hari ini; tagihan sebelumnya tetap.</span>}
      </label>
      <div className="dc-field">
        <span className="dc-label">Ditagih</span>
        <div className="dc-row" role="group" aria-label="Siklus tagihan">
          <Chip color="lavender" active={cycle === "monthly"} onClick={() => setCycle("monthly")} data-testid="sub-cycle-monthly">
            Tiap bulan
          </Chip>
          <Chip color="lavender" active={cycle === "yearly"} onClick={() => setCycle("yearly")} data-testid="sub-cycle-yearly">
            Tiap tahun
          </Chip>
        </div>
      </div>
      <div className="dc-row">
        <label className="dc-field">
          <span className="dc-label">Tanggal</span>
          <select className="dc-input" value={day} onChange={(e) => setDay(Number(e.target.value))} data-testid="sub-day">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {cycle === "yearly" && (
          <label className="dc-field">
            <span className="dc-label">Bulan</span>
            <select className="dc-input" value={month} onChange={(e) => setMonth(Number(e.target.value))} data-testid="sub-month">
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="dc-field">
        <span className="dc-label">Kategori</span>
        <div className="dc-chips-wrap">
          <div className="dc-chips" role="group" aria-label="Kategori langganan">
            {cats.map((c) => (
              <Chip key={c.id} color={c.warna} active={c.id === cat} onClick={() => setCat(c.id)} data-testid={`sub-cat-${c.id}`}>
                <span aria-hidden="true">{c.ikon}</span>&nbsp;{c.nama}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      {!sub && (
        <label className="dc-field">
          <span className="dc-label">Dihitung sejak</span>
          <input className="dc-input dc-input-plain" type="date" value={start} onChange={(e) => setStart(e.target.value)} data-testid="sub-start" />
          <span className="dc-label">Bulan-bulan sebelum tanggal ini tidak dihitung. Awal bulan ini membuat tagihan bulan ini yang sudah lewat ikut terpotong.</span>
        </label>
      )}
      {error && (
        <p className="dc-error" role="alert" data-testid="sub-error">
          {error}
        </p>
      )}
      <div className="dc-row">
        <Button variant="secondary" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" data-testid="sub-save">
          Simpan
        </Button>
      </div>
    </form>
  );
}
