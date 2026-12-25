import type { ReactNode } from "react";
import styles from "./controls.module.css";
import { Icon } from "./Icon";

type Props = { children: ReactNode; onPrevious: () => void; onNext: () => void; previousDisabled?: boolean; nextDisabled?: boolean; unit?: string };

/** One step back, what is shown, one step forward. Used for months, and for years inside the calendar. */
export function MonthNav({ children, onPrevious, onNext, previousDisabled, nextDisabled, unit = "Bulan" }: Props) {
  return (
    <div className={styles.nav}>
      <button type="button" className={styles.round} onClick={onPrevious} disabled={previousDisabled} aria-label={`${unit} sebelumnya`}><Icon name="left" className={styles.icon} /></button>
      {children}
      <button type="button" className={styles.round} onClick={onNext} disabled={nextDisabled} aria-label={`${unit} berikutnya`}><Icon name="right" className={styles.icon} /></button>
    </div>
  );
}
