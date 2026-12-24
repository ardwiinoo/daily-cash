import styles from "./Numpad.module.css";

type Props = { onDigit: (d: number) => void; onBackspace: () => void; onClear: () => void };

const KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** Twelve keys: 1-9, clear, 0, backspace. Each is at least 44 px. */
export function Numpad({ onDigit, onBackspace, onClear }: Props) {
  return (
    <div role="group" aria-label="Papan angka" className={styles.pad}>
      {KEYS.map((d) => (
        <button key={d} type="button" className={styles.key} onClick={() => onDigit(d)}>
          {d}
        </button>
      ))}
      <button type="button" className={`${styles.key} ${styles.aux}`} onClick={onClear} aria-label="Hapus semua angka">
        C
      </button>
      <button type="button" className={styles.key} onClick={() => onDigit(0)}>
        0
      </button>
      <button type="button" className={`${styles.key} ${styles.aux}`} onClick={onBackspace} aria-label="Hapus satu angka">
        ⌫
      </button>
    </div>
  );
}
