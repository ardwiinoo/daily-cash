import Link from "next/link";
import styles from "./TabBar.module.css";

export const TABS = [
  { href: "/", label: "Catat", icon: "M12 5v14M5 12h14" },
  { href: "/ringkasan", label: "Ringkasan", icon: "M5 19V9M12 19V5M19 19v-7" },
  { href: "/riwayat", label: "Riwayat", icon: "M12 7v5l3 2M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" },
  { href: "/langganan", label: "Langganan", icon: "M4 7h16v10H4zM4 11h16" },
  { href: "/profil", label: "Profil", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20a7 7 0 0 1 14 0" },
] as const;

/** Routes that exist so far. Tabs for screens that are not built yet stay hidden. */
const BUILT = new Set(["/", "/ringkasan", "/riwayat", "/langganan", "/profil"]);

/** Presentational bottom tab bar. `current` is the active pathname. */
export function TabBar({ current, showAll = false, badges = {}, online = true, onOffline }: { current: string; showAll?: boolean; badges?: Record<string, number>; online?: boolean; onOffline?: () => void }) {
  const tabs = TABS.filter((t) => showAll || BUILT.has(t.href));
  return (
    <nav aria-label="Navigasi utama" className={styles.bar}>
      <ul className={styles.list}>
        {tabs.map((t) => {
          const active = t.href === "/" ? current === "/" : current.startsWith(t.href);
          return (
            <li key={t.href} className={styles.item}>
              <Link
                href={t.href}
                className={styles.link}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                  // Moving to another screen needs the network; stay on the open screen and say why.
                  if (!online && !active) {
                    e.preventDefault();
                    onOffline?.();
                  }
                }}
              >
                <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true" focusable="false">
                  <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>
                  {t.label}
                  {badges[t.href] ? (
                    <>
                      <span className={styles.badge} aria-hidden="true">{badges[t.href]}</span>
                      <span className={styles.sr}>, {badges[t.href]} perlu perhatian</span>
                    </>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
