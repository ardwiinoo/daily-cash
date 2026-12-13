"use client";

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import CategoryChips from "@/components/app/CategoryChips";
import { EntryRow } from "@/components/app/EntryRow";
import Numpad from "@/components/app/Numpad";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import { useToast } from "@/components/ui/Toast";
import { useData } from "@/lib/data/store";
import { activeCategories, type CategoryType } from "@/lib/domain/categories";
import { CalendarIcon } from "@/components/ui/Icons";
import Section from "@/components/ui/Section";
import { currentMonth, formatShortDate, monthKeyOf, todayLocal } from "@/lib/domain/dates";
import { greeting } from "@/lib/domain/greeting";
import { totals } from "@/lib/domain/history";
import { applyKey, formatRupiah } from "@/lib/domain/money";
import { upcomingIn } from "@/lib/domain/subscriptions";

function yesterdayLocal(): string {
  const n = new Date();
  return todayLocal(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1));
}

// Sheet ubah/hapus hanya dimuat saat dibuka (menjaga JS awal kecil).
const EntryEditor = lazy(() => import("@/components/app/EntryEditor"));

export default function CatatPage() {
  const d = useData();
  const { toast } = useToast();
  const [today] = useState(() => todayLocal());
  const month = currentMonth();
  const type: CategoryType = d.vault.prefs.lastType;

  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(today);
  const [catId, setCatId] = useState<string | undefined>(undefined);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void d.loadMonth(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const cats = activeCategories(d.categories, type);
  const selected = cats.find((c) => c.id === catId) ?? cats.find((c) => c.id === d.vault.prefs.lastCat[type]) ?? cats[0];

  const monthEntries = d.entriesFor(month);
  const sum = useMemo(() => totals(monthEntries ?? []), [monthEntries]);
  const todays = (monthEntries ?? []).filter((e) => e.occurredOn === today);
  const hidden = d.vault.prefs.hideBalance;
  // tagihan langganan yang belum jatuh tempo bulan ini (yang sudah jatuh tempo sudah ada di saldo)
  const upcomingSubs = upcomingIn(d.vault.subs, month, today).reduce((a, c) => a + c.amt, 0);

  function setType(t: CategoryType) {
    setCatId(undefined);
    void d.updateVault((v) => ({ ...v, prefs: { ...v.prefs, lastType: t } }));
  }

  async function save() {
    setError(null);
    if (amount <= 0) return setError("Masukkan nominal dulu.");
    if (!selected) return setError("Pilih kategori.");
    try {
      const entry = await d.saveEntry({ occurredOn: date, amt: amount, type, cat: selected.id, note });
      if (d.vault.prefs.lastCat[type] !== selected.id) {
        void d.updateVault((v) => ({ ...v, prefs: { ...v.prefs, lastCat: { ...v.prefs.lastCat, [type]: selected.id } } }));
      }
      setAmount(0);
      setNote("");
      setDate(today);

      // Peringatan target (PRD 8.6): di dalam aplikasi, tepat setelah simpan; tiap ambang sekali per bulan.
      let alertText = "";
      if (type === "out" && monthKeyOf(entry.occurredOn) === month && monthEntries && (d.vault.target > 0 || Object.keys(d.vault.catTargets).length > 0)) {
        const { evaluateAlerts, markAlerts, targetStatus } = await import("@/lib/domain/summary"); // hanya dimuat bila ada target
        const outs = monthEntries.filter((e) => e.type === "out");
        const spentAfter = outs.reduce((a, e) => a + e.amt, 0) + entry.amt;
        const catAfter = outs.filter((e) => e.cat === entry.cat).reduce((a, e) => a + e.amt, 0) + entry.amt;
        const shown = d.vault.alerts[month] ?? [];
        const now = new Date();
        const total = evaluateAlerts({ scope: "total", status: targetStatus(d.vault.target, spentAfter, month, now), shown, fmt: formatRupiah });
        const perCat = evaluateAlerts({ scope: entry.cat, label: selected.nama, status: targetStatus(d.vault.catTargets[entry.cat], catAfter, month, now), shown, fmt: formatRupiah });
        const marks = [...total.mark, ...perCat.mark];
        if (marks.length > 0) void d.updateVault((v) => ({ ...v, alerts: markAlerts(v.alerts, month, marks) }));
        alertText = [...total.messages, ...perCat.messages].join(" ");
      }
      toast({
        message: alertText ? `Tersimpan: ${formatRupiah(entry.amt)}. ${alertText}` : `Tersimpan: ${formatRupiah(entry.amt)}`,
        actionLabel: "Urungkan",
        onAction: () => void d.removeEntry(entry.id),
        duration: alertText ? 8000 : undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    }
  }

  return (
    <>
      <header className="dc-page-header">
        <h1 className="dc-title" data-testid="greeting">
          {greeting(new Date().getHours(), d.vault.name)}
        </h1>
        <p className="dc-subtitle">Catat uang hari ini</p>
      </header>

      <Card>
        <div className="dc-between">
          <div>
            <p className="dc-label">Saldo bulan ini</p>
            <p className={`dc-balance ${sum.saldo < 0 && !hidden ? "dc-neg" : ""}`} data-testid="balance">
              {hidden ? "Rp •••••" : formatRupiah(sum.saldo)}
            </p>
          </div>
          <Button
            variant="secondary"
            aria-pressed={!hidden}
            aria-label={hidden ? "Tampilkan saldo" : "Sembunyikan saldo"}
            onClick={() => void d.updateVault((v) => ({ ...v, prefs: { ...v.prefs, hideBalance: !v.prefs.hideBalance } }))}
            data-testid="toggle-balance"
          >
            {hidden ? "Tampilkan" : "Sembunyikan"}
          </Button>
        </div>
        {upcomingSubs > 0 && (
          <p className="dc-subtitle dc-mt" data-testid="home-subs">
            Langganan akan datang {hidden ? "Rp •••••" : formatRupiah(upcomingSubs)} · sisa{" "}
            <strong className={sum.saldo - upcomingSubs < 0 && !hidden ? "dc-neg" : ""}>{hidden ? "Rp •••••" : formatRupiah(sum.saldo - upcomingSubs)}</strong>
          </p>
        )}
        {d.vault.target > 0 && (
          <div className="dc-stack dc-mt" data-testid="home-target">
            <progress className="dc-progress" max={d.vault.target} value={Math.min(sum.out, d.vault.target)} data-level={sum.out > d.vault.target ? "over" : sum.out >= d.vault.target * 0.8 ? "warn" : "ok"} aria-label="Terpakai dari target bulan ini" />
            <p className="dc-subtitle">
              Target: {formatRupiah(sum.out)} dari {formatRupiah(d.vault.target)}
            </p>
          </div>
        )}
      </Card>

      <div className="dc-seg" role="group" aria-label="Jenis catatan">
        <button type="button" data-kind="out" aria-pressed={type === "out"} onClick={() => setType("out")} data-testid="type-out">
          Pengeluaran
        </button>
        <button type="button" data-kind="in" aria-pressed={type === "in"} onClick={() => setType("in")} data-testid="type-in">
          Pemasukan
        </button>
      </div>

      <div className="dc-amount" aria-live="polite" data-testid="amount">
        {formatRupiah(amount)}
      </div>
      <Numpad onKey={(k) => setAmount((a) => applyKey(a, k))} />

      <div className="dc-row" role="group" aria-label="Tanggal">
        <Chip color="lavender" active={date === today} onClick={() => setDate(today)} data-testid="date-today">
          Hari ini
        </Chip>
        <Chip color="lavender" active={date === yesterdayLocal()} onClick={() => setDate(yesterdayLocal())} data-testid="date-yesterday">
          Kemarin
        </Chip>
        <Chip
          color="lavender"
          active={date !== today && date !== yesterdayLocal()}
          onClick={() => {
            const el = pickerRef.current;
            if (!el) return;
            if (typeof el.showPicker === "function") el.showPicker();
            else el.focus();
          }}
          data-testid="date-pick"
        >
          <CalendarIcon />
          {date !== today && date !== yesterdayLocal() ? formatShortDate(date) : "Pilih tanggal"}
        </Chip>
        <input
          ref={pickerRef}
          className="dc-visually-hidden-input"
          type="date"
          max={today}
          value={date}
          aria-label="Tanggal lain"
          tabIndex={-1}
          onChange={(e) => setDate(e.target.value || today)}
          data-testid="date-input"
        />
      </div>

      <CategoryChips categories={cats} tipe={type} selectedId={selected?.id} onSelect={(c) => setCatId(c.id)} />

      <label className="dc-field">
        <span className="dc-label">Catatan (opsional)</span>
        <input className="dc-input dc-input-plain" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="mis. makan siang" data-testid="note" autoComplete="off" />
      </label>

      {error && (
        <p className="dc-error" role="alert" data-testid="catat-error">
          {error}
        </p>
      )}
      <Button onClick={save} data-testid="save">
        Simpan
      </Button>

      <Section id="hari-ini" title="Hari ini">
        {todays.length === 0 ? (
          <p className="dc-muted" data-testid="today-empty">
            Belum ada catatan hari ini.
          </p>
        ) : (
          <div className="dc-rows" data-testid="today-list">
            {todays.map((e) => (
              <EntryRow key={e.id} entry={e} categories={d.categories} onOpen={setEditing} />
            ))}
          </div>
        )}
      </Section>

      {editing && (
        <Suspense fallback={null}>
          <EntryEditor entryId={editing} onClose={() => setEditing(null)} />
        </Suspense>
      )}
    </>
  );
}
