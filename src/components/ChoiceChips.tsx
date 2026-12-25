import { useId } from "react";
import { Chip, type Tone } from "./Chip";
import styles from "./controls.module.css";
import field from "./Field.module.css";

type Props<T extends string> = { label: string; hideLabel?: boolean; value: T; options: readonly { value: T; label: string; tone?: Tone }[]; onChange: (value: T) => void };

/** Two or three fixed options, all visible, exactly one selected. */
export function ChoiceChips<T extends string>({ label, hideLabel, value, options, onChange }: Props<T>) {
  const id = useId();
  return (
    <div className={field.field}>
      {hideLabel ? null : <span id={id} className={field.label}>{label}</span>}
      <div role="group" aria-label={hideLabel ? label : undefined} aria-labelledby={hideLabel ? undefined : id} className={styles.chips}>
        {options.map((o) => (
          <Chip key={o.value} tone={o.tone ?? "lavender"} pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</Chip>
        ))}
      </div>
    </div>
  );
}
