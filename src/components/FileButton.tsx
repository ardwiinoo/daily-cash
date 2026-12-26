import button from "./Button.module.css";
import styles from "./controls.module.css";
import { Icon } from "./Icon";

type Props = {
  label: string;
  accept: string;
  onPick: (file: File | undefined) => void;
  icon?: Parameters<typeof Icon>[0]["name"];
  /** Opens the camera at the back instead of the files, on devices that have one. */
  camera?: boolean;
  primary?: boolean;
  disabled?: boolean;
};

/** Opens the device's file dialog. The real input stays in place for keyboards and screen readers. */
export function FileButton({ label, accept, onPick, icon = "file", camera, primary, disabled }: Props) {
  return (
    <label className={`${button.button} ${primary ? button.primary : button.secondary} ${styles.file}`} data-disabled={disabled || undefined}>
      <input type="file" accept={accept} capture={camera ? "environment" : undefined} disabled={disabled} className={styles.hiddenInput} onChange={(e) => onPick(e.target.files?.[0])} />
      <Icon name={icon} className={styles.icon} />
      {label}
    </label>
  );
}
