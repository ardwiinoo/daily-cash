import button from "./Button.module.css";
import styles from "./controls.module.css";
import { Icon } from "./Icon";

/** Opens the device's file dialog. The real input stays in place for keyboards and screen readers. */
export function FileButton({ label, accept, onPick }: { label: string; accept: string; onPick: (file: File | undefined) => void }) {
  return (
    <label className={`${button.button} ${button.secondary} ${styles.file}`}>
      <input type="file" accept={accept} className={styles.hiddenInput} onChange={(e) => onPick(e.target.files?.[0])} />
      <Icon name="file" className={styles.icon} />
      {label}
    </label>
  );
}
