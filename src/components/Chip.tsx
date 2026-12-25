import type { ReactNode } from "react";
import styles from "./Chip.module.css";

export type Tone = "mint" | "mawar" | "lavender" | "mentega" | "langit" | "persik" | "sage" | "muda";

type Props = {
  tone?: Tone;
  children: ReactNode;
  /** When given, the chip is a toggle button; otherwise a static label. */
  onClick?: () => void;
  pressed?: boolean;
  /** For a chip that is an action, not a toggle: its spoken name. */
  label?: string;
};

export function Chip({ tone = "lavender", children, onClick, pressed, label }: Props) {
  const cls = `${styles.chip} ${styles[tone]}`;
  if (!onClick) return <span className={cls}>{children}</span>;
  return (
    <button type="button" className={`${cls} ${styles.action}`} aria-label={label} aria-pressed={label ? undefined : (pressed ?? false)} onClick={onClick}>
      {children}
    </button>
  );
}
