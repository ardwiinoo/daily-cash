import type { ReactNode } from "react";
import controls from "@/components/controls.module.css";
import field from "@/components/Field.module.css";
import numpad from "@/components/Numpad.module.css";
import styles from "./app.module.css";
import look from "./badge.module.css";
import { BILLS_NOTE, BillRows, ButtonShape, ChipShape, DeviceRows, EntryRows, FieldShape, HeadingShape, Line, ReminderShapes, Shapes, SummaryShapes } from "./SkeletonParts";
import sk from "./skeleton.module.css";

/*
 * What the server sends for each signed-in screen, and what Next prefetches for the tabs. Titles are real text;
 * nothing here depends on the person.
 */

function Frame({ title, page = styles.page, children }: { title: ReactNode; page?: string; children: ReactNode }) {
  return (
    <main className={page} aria-busy="true">
      {title}
      <p role="status" className={styles.sr}>Sedang memuat</p>
      {children}
      {/* Works without scripts: CSS reveals it late, in case the app's code never runs. */}
      <a href="?" className={styles.rescue}>Coba lagi</a>
    </main>
  );
}

const MonthBar = () => (
  <Shapes>
    <div className={controls.nav}><span className={`${controls.round} ${sk.shape}`} /><Line like="Des 2026" /><span className={`${controls.round} ${sk.shape}`} /></div>
  </Shapes>
);

export function CatatSkeleton({ scan = false }: { scan?: boolean }) {
  // The greeting depends on the device's clock and the name, so the server only keeps its place.
  return (
    <Frame page={`${styles.page} ${styles.catat}`} title={<h1 className={styles.title}><span className={styles.sr}>Catat</span><span className={sk.group} aria-hidden="true"><Line like="Selamat pagi" /></span></h1>}>
      <Shapes>
        <div className={styles.typeRow}><div className={styles.row}><ChipShape like="Keluar" /><ChipShape like="Masuk" /></div>{scan ? <span className={`${styles.scan} ${sk.shape}`}><span className={styles.icon} /><span className={sk.ghost}>Pindai</span></span> : null}</div>
        <span className={`${styles.amount} ${sk.shape}`}><span className={sk.ghost}>Rp 0</span></span>
        <div className={look.tiles}>{Array.from({ length: 8 }, (_, i) => <span key={i} className={`${look.tile} ${sk.shape}`} />)}</div>
        <div className={`${styles.row} ${styles.dates}`}>{["Hari ini", "Kemarin", "Tanggal lain"].map((c) => <ChipShape key={c} like={c} />)}</div>
        <span className={`${field.input} ${sk.shape}`} />
        <div className={numpad.pad} data-skeleton="numpad">{Array.from({ length: 12 }, (_, i) => <span key={i} className={`${numpad.key} ${sk.shape}`} />)}</div>
        <div className={styles.save}><ButtonShape like="Simpan" /></div>
      </Shapes>
    </Frame>
  );
}

export function RiwayatSkeleton() {
  return (
    <Frame page={`${styles.page} ${styles.wide}`} title={<h1 className={styles.title}>Riwayat</h1>}>
      <div className={styles.split}>
      <div className={styles.side}>
      <Shapes>
        <div className={styles.search}><div className={styles.grow}><FieldShape label="Cari catatan" /></div><ButtonShape like="⋯⋯ Filter" /></div>
        <div className={styles.row}>{["Semua", "Keluar", "Masuk"].map((c) => <ChipShape key={c} like={c} />)}</div>
      </Shapes>
      <MonthBar />
      </div>
      <div className={styles.region}><EntryRows /></div>
      </div>
    </Frame>
  );
}

export function RingkasanSkeleton() {
  return (
    <Frame page={`${styles.page} ${styles.wide}`} title={<h1 className={styles.title}>Ringkasan</h1>}>
      <MonthBar />
      <SummaryShapes />
    </Frame>
  );
}

export function LanggananSkeleton() {
  return (
    <Frame title={<h1 className={styles.title}>Langganan</h1>}>
      <p className={styles.muted}>{BILLS_NOTE}</p>
      <BillRows />
    </Frame>
  );
}

export function ProfilSkeleton() {
  return (
    <Frame title={<h1 className={styles.title}>Profil</h1>}>
      <Shapes>
        <section className={styles.col}>
          <HeadingShape like="Tentang kamu" />
          <FieldShape label="Namamu" hint="Dipakai untuk sapaan di halaman Catat. Boleh kosong." />
          <div className={styles.row}><ButtonShape like="Simpan nama" /></div>
        </section>
        <section className={styles.col}>
          <HeadingShape like="Data dan bantuan" />
          <div className={styles.card}>{["Kelola kategori", "Ekspor CSV", "Impor CSV", "Lihat panduan"].map((b) => <span key={b} className={styles.entry}><Line like={b} /></span>)}</div>
          <Line like="File CSV dibuat di perangkatmu dan isinya tidak terenkripsi. Simpan di tempat yang aman." />
        </section>
      </Shapes>
      <section className={styles.col}><ReminderShapes /></section>
      <DeviceRows />
    </Frame>
  );
}
