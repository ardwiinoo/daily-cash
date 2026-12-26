import type { ReactNode } from "react";
import button from "@/components/Button.module.css";
import controls from "@/components/controls.module.css";
import chip from "@/components/Chip.module.css";
import field from "@/components/Field.module.css";
import styles from "./app.module.css";
import look from "./badge.module.css";
import charts from "./charts.module.css";
import sk from "./skeleton.module.css";

/*
 * Placeholders made of the real elements' classes, so they keep the real sizes. No client code: the server
 * renders them for whole screens, and the on-demand bodies reuse them while their data loads.
 */

/** Said at the top of Langganan, also while it loads. */
export const BILLS_NOTE = "Aplikasi ini hanya mencatat dan tidak membayar apa pun. Tagihan baru memotong saldo setelah kamu menandainya dibayar.";

export const Shapes = ({ children }: { children: ReactNode }) => <div className={sk.group} aria-hidden="true">{children}</div>;

/** A bar with the size of the given text. */
export const Line = ({ like, className = "" }: { like: string; className?: string }) => (
  <span className={`${sk.shape} ${sk.line} ${className}`}><span className={sk.ghost}>{like}</span></span>
);
const Boxed = ({ like, className }: { like: string; className: string }) => (
  <span className={`${className} ${sk.shape}`}><span className={sk.ghost}>{like}</span></span>
);
export const ChipShape = ({ like }: { like: string }) => <Boxed like={like} className={`${chip.chip} ${chip.action}`} />;
export const ButtonShape = ({ like }: { like: string }) => <Boxed like={like} className={`${button.button} ${controls.file}`} />;
export const FieldShape = ({ label, hint }: { label: string; hint?: string }) => (
  <div className={field.field}>
    <Line like={label} className={`${field.label} ${sk.fit}`} />
    <span className={`${field.input} ${sk.shape}`} />
    {hint ? <span className={`${field.hint} ${sk.shape} ${sk.line} ${sk.fit}`}><span className={sk.ghost}>{hint}</span></span> : null}
  </div>
);
export const BadgeShape = ({ small }: { small?: boolean }) => <span className={`${look.badge} ${small ? look.small : ""} ${sk.shape}`} />;
export const HeadingShape = ({ like }: { like: string }) => <Line like={like} className={`${styles.heading} ${sk.fit}`} />;

/** Days of history: a day line, then its entries. */
export function EntryRows() {
  return (
    <Shapes>
      {[3, 2, 2].map((n, day) => (
        <section key={day} className={styles.day}>
          <div className={styles.dayhead}>
            <Line like="Kemarin" />
            <Line like="Keluar Rp 00.000" className={styles.totals} />
          </div>
          <div className={styles.card}>
            {Array.from({ length: n }, (_, i) => (
              <span key={i} className={styles.entry}>
                <span className={styles.withBadge}><BadgeShape /><span className={styles.entryText}><Line like="Kategori" /><Line like="catatan" className={styles.entryNote} /></span></span>
                <Line like="Rp 00.000" />
              </span>
            ))}
          </div>
        </section>
      ))}
    </Shapes>
  );
}

/** The figures and charts of Ringkasan. */
export function SummaryShapes() {
  return (
    <Shapes>
      <div className={styles.columns}>
      <div className={styles.region}>
      <div className={styles.col}>
        <HeadingShape like="Bulan ini dalam angka" />
        <div className={charts.cards}>
          {["Masuk", "Keluar", "Selisih"].map((t) => (
            <div key={t} className={`${charts.stat} ${sk.shape} ${t === "Selisih" ? charts.statWide : ""}`}>
              <span className={`${charts.statLabel} ${sk.ghost}`}>{t}</span>
              <span className={`${charts.statValue} ${sk.ghost}`}>Rp 0</span>
            </div>
          ))}
        </div>
        <Line like="Saldo total: Rp 0.000.000" className={sk.fit} />
      </div>
      <div className={styles.row}><ButtonShape like="Atur target" /></div>
      <div className={styles.col}>
        <HeadingShape like="Pengeluaran per kategori" />
        <div className={charts.donutWrap}>
          <span className={`${charts.donut} ${charts.round} ${charts.donutBox} ${sk.shape}`} />
          <div>
            {["Makan", "Transport", "Belanja"].map((c) => (
              <div key={c} className={charts.legendItem}>
                <BadgeShape small />
                <span><Line like={c} /></span>
                <Line like="Rp 000.000" className={charts.legendAmount} />
                <Line like="00%" className={charts.legendPct} />
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
      <div className={styles.region}>
      <div className={styles.col}>
        <HeadingShape like="Pengeluaran harian" />
        <span className={`${charts.barsPlace} ${sk.shape} ${sk.line}`} />
      </div>
      </div>
      </div>
    </Shapes>
  );
}

/** Bills of this month. */
export function BillRows() {
  return (
    <Shapes>
      <div className={styles.col}>
        <HeadingShape like="! Terlambat · 1 · Rp 000.000" />
        <div className={styles.card}>
        {[1, 2].map((n) => (
          <div key={n} className={styles.cardBody}>
            <div className={styles.dayhead}>
              <span className={styles.withBadge}><BadgeShape /><span className={styles.entryText}><Line like="Nama langganan" /><Line like="Kemarin" className={styles.entryNote} /></span></span>
              <Line like="Rp 000.000" />
            </div>
            <div className={styles.actions}><ButtonShape like="Tandai sudah dibayar" /><ButtonShape like="Ubah nominal atau tanggal" /><ButtonShape like="Lewati" /></div>
          </div>
        ))}
        </div>
      </div>
    </Shapes>
  );
}

export function DeviceRows() {
  return (
    <Shapes>
      <div className={styles.card}><span className={styles.cardRow}><span className={styles.entryText}><Line like="Perangkat" /><Line like="Terakhir dipakai" className={styles.entryNote} /></span></span></div>
    </Shapes>
  );
}

/** The reminder settings, as tall as the usual card. */
export function ReminderShapes() {
  return (
    <Shapes>
      <Line like="Satu notifikasi lembut sehari, tanpa nominal atau data apa pun. Tidak dikirim bila hari itu kamu sudah mencatat." />
      <span className={controls.switch}><Line like="Nyalakan pengingat harian" /><span className={`${controls.track} ${sk.shape}`} /></span>
      <FieldShape label="Jam pengingat" />
      <div className={styles.week}>{["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((d) => <ChipShape key={d} like={d} />)}</div>
      <div className={styles.row}><ButtonShape like="Simpan pengingat" /></div>
      <HeadingShape like="Notifikasi di sini" />
      <div className={styles.row}><ButtonShape like="Aktifkan di perangkat ini" /><ButtonShape like="Kirim tes" /></div>
      <Line like="Belum ada perangkat yang aktif." className={sk.fit} />
    </Shapes>
  );
}
