"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { amountsHidden, onAmountsHidden, setAmountsHidden } from "@/lib/client/privacy";
import { formatRupiah } from "@/lib/domain/money";
import styles from "./app.module.css";

/** The same for every amount, so its size is not given away either. */
export const MASK = "Rp •••••";
const SPOKEN = "nominal disembunyikan";

/** The same text for assistive technology. */
export const spoken = (text: string) => text.replaceAll(MASK, SPOKEN);

/** An amount in a form or sheet that the person opened to read or change it. It stays visible while others are hidden. */
export const typed = (n: number) => `Rp ${formatRupiah(n)}`;

const signed = (n: number) => `${n < 0 ? "−" : ""}${typed(n)}`;
const Masked = () => (
  <>
    <span aria-hidden="true">{MASK}</span>
    <span className={styles.sr}>{SPOKEN}</span>
  </>
);

/**
 * How the screens write amounts, following the person's choice to hide them. `rp` and `signed` are for the page,
 * `text` and `signedText` for places that need a string; pass those through `spoken` in accessible names.
 */
export function useMoney() {
  const hidden = useSyncExternalStore(onAmountsHidden, amountsHidden, () => false);
  return {
    hidden,
    rp: (n: number) => (hidden ? <Masked /> : typed(n)),
    signed: (n: number) => (hidden ? <Masked /> : signed(n)),
    text: (n: number) => (hidden ? MASK : typed(n)),
    signedText: (n: number) => (hidden ? MASK : signed(n)),
  };
}

/** The title of a screen with amounts, and the eye that hides them on all of them. */
export function MoneyTitle({ children }: { children: string }) {
  const { hidden } = useMoney();
  return (
    <header className={styles.titleRow}>
      <h1 className={styles.title}>{children}</h1>
      <button type="button" className={styles.eye} aria-label={hidden ? "Tampilkan nominal" : "Sembunyikan nominal"} onClick={() => setAmountsHidden(!hidden)}>
        <Icon name={hidden ? "eyeOff" : "eye"} className={styles.icon} />
      </button>
    </header>
  );
}
