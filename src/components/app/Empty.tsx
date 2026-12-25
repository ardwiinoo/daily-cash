import type { ReactNode } from "react";
import a from "./art.module.css";
import styles from "./app.module.css";

const Svg = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 96 96" className={styles.art} aria-hidden="true" focusable="false">{children}</svg>
);

/** A page with a pencil. */
export const ArtNote = () => (
  <Svg>
    <rect x="20" y="14" width="46" height="62" rx="6" className={a.paper} />
    <path d="M30 30h26M30 42h26M30 54h14" className={a.line} />
    <path d="M52 74l3-12 20-20 9 9-20 20z" className={a.mentega} />
  </Svg>
);

/** A magnifier over an empty line. */
export const ArtSearch = () => (
  <Svg>
    <path d="M14 78h40" className={a.line} />
    <circle cx="44" cy="40" r="22" className={a.lavender} />
    <path d="M60 56l20 20M36 40h16" className={a.line} />
  </Svg>
);

/** Bars waiting to grow. */
export const ArtChart = () => (
  <Svg>
    <path d="M14 78h68" className={a.line} />
    <rect x="22" y="58" width="12" height="20" rx="3" className={a.mint} />
    <rect x="42" y="42" width="12" height="36" rx="3" className={a.lavender} />
    <rect x="62" y="26" width="12" height="52" rx="3" className={a.mentega} />
  </Svg>
);

/** A calendar page with one bill. */
export const ArtBill = () => (
  <Svg>
    <rect x="16" y="20" width="64" height="58" rx="6" className={a.paper} />
    <path d="M16 36h64M32 12v14M64 12v14" className={a.line} />
    <rect x="46" y="48" width="22" height="18" rx="4" className={a.mentega} />
  </Svg>
);

/** Nothing to show yet: a drawing, a short text, and exactly one action. */
export function Empty({ art, title, text, children }: { art: ReactNode; title?: string; text: string; children: ReactNode }) {
  return (
    <section className={styles.empty} aria-labelledby={title ? "empty-h" : undefined}>
      {art}
      {title ? <h2 id="empty-h" className={styles.heading}>{title}</h2> : null}
      <p className={styles.muted}>{text}</p>
      {children}
    </section>
  );
}
