"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { useToast } from "@/components/Toast";
import { nowDate, nowIso, nowMs } from "@/lib/client/clock";
import { dateBrief, dayLabel, monthLabel, todayLocal } from "@/lib/domain/dates";
import { groupsFor, periodOf, periodStart, subEntryId, type Charge, type Row, type Status, type Subscription } from "@/lib/domain/subscriptions";
import { useApp } from "./AppProvider";
import { CategoryBadge } from "./Badge";
import { ArtBill, Empty } from "./Empty";
import { MoneyTitle, useMoney } from "./money";
import { BILLS_NOTE, BillRows } from "./SkeletonParts";
import styles from "./app.module.css";
import { useFirst } from "./useFirst";

const charges = () => import("@/lib/client/charges");
const Extras = dynamic(() => import("./LanggananExtras").then((m) => m.LanggananExtras), { ssr: false });
const PaySheet = dynamic(() => import("./PaySheet").then((m) => m.PaySheet), { ssr: false });
const DeleteQuestion = dynamic(() => import("./DeleteQuestion").then((m) => m.DeleteQuestion), { ssr: false });
const RemoveSub = dynamic(() => import("./RemoveSub").then((m) => m.RemoveSub), { ssr: false });
const SubSheet = dynamic(() => import("./SubSheet").then((m) => m.SubSheet), { ssr: false });

const GROUPS: { status: Status; title: string; icon: string }[] = [
  { status: "overdue", title: "Terlambat", icon: "!" },
  { status: "pending", title: "Menunggu", icon: "…" },
  { status: "paid", title: "Dibayar", icon: "✓" },
  { status: "skipped", title: "Dilewati", icon: "–" },
];
const NO_PAID: ReadonlyMap<string, number> = new Map();
const NO_DATES: ReadonlyMap<string, string> = new Map();

export function LanggananBody() {
  const app = useApp();
  const toast = useToast();
  const { rp } = useMoney();
  const [paid, setPaid] = useState(NO_PAID);
  const [paidOn, setPaidOn] = useState(NO_DATES);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [paying, setPaying] = useState<Charge | null>(null);
  const [editing, setEditing] = useState<Subscription | "new" | null>(null);
  const [removing, setRemoving] = useState<Subscription | null>(null);
  /** A paid bill whose expense would be deleted. */
  const [unpaying, setUnpaying] = useState<Row | null>(null);
  /** Known once the projection has every entry. The form uses it, and never loads it by itself. */
  const [balance, setBalance] = useState<number | null>(null);
  const latest = useRef(0);

  const today = todayLocal(nowDate());
  const month = periodOf(today);
  const subs = app.vault?.subs ?? [];
  const skips = app.vault?.skips ?? {};

  const reload = useCallback(async () => {
    if (!app.ctx) return;
    const mine = ++latest.current; // only the newest load may write to the screen
    const queue = await app.store.all();
    const { loadPaid } = await charges();
    const r = await loadPaid(app.ctx, queue, todayLocal(nowDate()));
    if (mine !== latest.current) return;
    setFailed(!r.ok || (r.offline && navigator.onLine));
    if (r.ok) {
      setPaid(r.paid);
      setPaidOn(r.paidOn);
    }
    setLoading(false);
  }, [app.ctx, app.store]);

  useEffect(() => {
    // Loads on mount and whenever the data changes (rev, pending).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload, app.rev, app.pending]);

  const first = useFirst(!loading);
  const waiting = loading && subs.length > 0; // without subscriptions there is nothing to look up
  const groups = groupsFor(subs, paid, skips, month, today);
  const offlineMsg = "Butuh koneksi untuk mengubah daftar lewati. Coba lagi saat online ya.";

  async function quickPay(c: Charge) {
    if (!app.ctx || !app.vault) return;
    const { markPaid, undoPaid } = await charges();
    await markPaid(app.ctx, app.save, app.vault.categories, c, c.sub.amt, today, { ts: nowIso(), ms: nowMs() });
    toast("Ditandai dibayar.", { label: "Urungkan", onClick: () => void undoPaid(app.save, c, nowMs()) });
  }

  async function skip(c: Charge) {
    const { setSkip } = await charges();
    const r = await setSkip(app.changeVault, c, true, today);
    if (!r.ok) return toast(offlineMsg);
    toast("Bulan ini dilewati.", { label: "Urungkan", onClick: () => void setSkip(app.changeVault, c, false, today) });
  }

  async function undo(row: Row) {
    const { setSkip, undoPaid, markPaid } = await charges();
    if (row.status === "skipped") {
      const r = await setSkip(app.changeVault, row, false, today);
      return toast(r.ok ? "Tanda lewati dibatalkan." : offlineMsg);
    }
    const id = subEntryId(row.sub.id, row.period);
    const amt = paid.get(id) ?? row.sub.amt;
    const date = paidOn.get(id) ?? today;
    setUnpaying(null);
    await undoPaid(app.save, row, nowMs());
    const ctx = app.ctx;
    toast("Tanda dibayar dibatalkan dan catatannya dihapus.", {
      label: "Urungkan",
      onClick: () => {
        if (ctx && app.vault) void markPaid(ctx, app.save, app.vault.categories, row, amt, date, { ts: nowIso(), ms: nowMs() });
      },
    });
  }

  const actions = (r: Row) => {
    if (r.status === "paid" || r.status === "skipped")
      return <Button variant="ghost" className={styles.tight} onClick={() => (r.status === "paid" ? setUnpaying(r) : void undo(r))} aria-label={`Batalkan ${r.sub.name}`}>Batalkan</Button>;
    return (
      <>
        <Button variant="secondary" onClick={() => quickPay(r)} aria-label={`Tandai sudah dibayar ${r.sub.name}`}>Tandai sudah dibayar</Button>
        <Button variant="ghost" className={styles.tight} onClick={() => setPaying(r)} aria-label={`Ubah nominal atau tanggal ${r.sub.name}`}>Ubah nominal atau tanggal</Button>
        <Button variant="ghost" className={styles.tight} onClick={() => skip(r)} aria-label={`Lewati bulan ini ${r.sub.name}`}>Lewati bulan ini</Button>
      </>
    );
  };

  return (
    <main className={`${styles.page} ${styles.enter}`}>
      <MoneyTitle>Langganan</MoneyTitle>
      <p className={styles.muted}>{BILLS_NOTE}</p>
      {failed && subs.length > 0 ? (
        <div className={styles.col}>
          <p role="alert" className={styles.error}>Belum bisa memuat status tagihan. Coba lagi sebentar lagi ya.</p>
          <div className={styles.row}><Button variant="secondary" onClick={() => void reload()}>Coba lagi</Button></div>
        </div>
      ) : null}
      {!app.online ? <p className={styles.notice}>Kamu sedang offline. Menandai dibayar tetap bisa; menambah atau mengubah langganan butuh koneksi.</p> : null}

      <div className={`${styles.region} ${first ? styles.first : ""}`} aria-busy={waiting}>
      {waiting ? (
        <BillRows />
      ) : subs.length === 0 ? (
        <Empty art={<ArtBill />} title="Belum ada langganan" text="Tambahkan langganan seperti Netflix atau internet. Tagihannya tampil sebagai perkiraan dan baru memotong saldo setelah kamu menandainya dibayar.">
          <Button onClick={() => setEditing("new")}>Tambah langganan</Button>
        </Empty>
      ) : (
        GROUPS.map((g) => {
          const group = groups[g.status];
          if (group.count === 0) return null;
          return (
            <section key={g.status} aria-labelledby={`g-${g.status}`} className={styles.col}>
              <h2 id={`g-${g.status}`} className={styles.heading}>
                <span aria-hidden="true">{g.icon} </span>
                {g.title} · {group.count} · {rp(group.total)}
              </h2>
              <ul className={styles.card}>
                {group.rows.map((r) => (
                  <li key={`${r.sub.id}:${r.period}`} className={styles.cardBody}>
                    <div className={styles.dayhead}>
                      <span className={styles.withBadge}>
                      <CategoryBadge cats={app.vault?.categories ?? []} id={r.sub.cat} />
                      <span className={styles.entryText}>
                        <span>{r.sub.name}</span>
                        <span className={styles.entryNote}>{r.period === month ? dayLabel(r.date, today) : `Tagihan periode ${monthLabel(periodStart(r.period))}`}</span>
                      </span>
                      </span>
                      <span className={styles.out}>{rp(r.amount)}</span>
                    </div>
                    <div className={styles.actions}>{actions(r)}</div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {!loading && subs.length > 0 && GROUPS.every((g) => groups[g.status].count === 0) ? <p className={styles.muted}>Tidak ada tagihan bulan ini.</p> : null}

      {subs.length > 0 && !waiting ? <Extras subs={subs} skips={skips} month={month} today={today} onEdit={setEditing} onRemove={setRemoving} paid={paid} cats={app.vault?.categories ?? []} onBalance={setBalance} /> : null}
      </div>

      {paying ? <PaySheet charge={paying} onClose={() => setPaying(null)} /> : null}
      {removing ? <RemoveSub sub={removing} onClose={() => setRemoving(null)} /> : null}
      {unpaying ? (
        <DeleteQuestion title={`Batalkan pembayaran ${unpaying.sub.name}?`} onYes={async () => void (await undo(unpaying))} onClose={() => setUnpaying(null)}>
          <p className={styles.flush}>Catatan pengeluaran <span className={styles.nowrap}>{rp(unpaying.amount)}</span> tanggal {dateBrief(paidOn.get(subEntryId(unpaying.sub.id, unpaying.period)) ?? today)} akan dihapus.</p>
          <p className={styles.muted}>Langganannya tetap ada, dan tagihannya kembali belum dibayar.</p>
        </DeleteQuestion>
      ) : null}
      {editing ? <SubSheet sub={editing === "new" ? null : editing} paid={paid} balance={balance} onClose={() => setEditing(null)} /> : null}
    </main>
  );
}
