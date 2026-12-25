import type { ReactNode } from "react";
import type { Tone } from "@/lib/domain/look";
import styles from "./Chip.module.css";
import palette from "./palette.module.css";

export type ChipTone = Tone | "main";

type Props = {
  tone?: ChipTone;
  children: ReactNode;
  /** When given, the chip is a toggle button; otherwise a static label. */
  onClick?: () => void;
  pressed?: boolean;
  /** For a chip that is an action, not a toggle: its spoken name. */
  label?: string;
};

export function Chip({ tone = "main", children, onClick, pressed, label }: Props) {
  const cls = `${styles.chip} ${palette[tone]}`;
  if (!onClick) return <span className={cls}>{children}</span>;
  return (
    <button type="button" className={`${cls} ${styles.action}`} aria-label={label} aria-pressed={label ? undefined : (pressed ?? false)} onClick={onClick}>
      {children}
    </button>
  );
}
