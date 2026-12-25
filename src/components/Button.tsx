import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

type Variant = "primary" | "secondary" | "ghost" | "danger";

/**
 * `busy` keeps the size, the name, and the focus, ignores further taps, and shows a moving mark after a moment.
 * Pass it (also as false) for actions that can take long, so that the announcement has a place from the start.
 */
export function Button({ variant = "primary", type = "button", className, busy, onClick, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  const cls = [styles.button, styles[variant], className].filter(Boolean).join(" ");
  if (busy === undefined)
    return (
      <button type={type} className={cls} onClick={onClick} {...rest}>
        {children}
      </button>
    );
  return (
    <>
      <button type={type} className={cls} aria-busy={busy} aria-disabled={busy || undefined} onClick={busy ? (e) => e.preventDefault() : onClick} {...rest}>
        <span className={styles.label}>{children}</span>
        {busy ? <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span> : null}
      </button>
      <span aria-live="polite" className={styles.sr}>{busy ? "Sedang diproses" : ""}</span>
    </>
  );
}
