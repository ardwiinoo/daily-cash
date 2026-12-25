import styles from "./controls.module.css";

/** On or off. The text belongs to the touch area. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={styles.switch}>
      <span>{label}</span>
      <input type="checkbox" role="switch" className={styles.track} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
