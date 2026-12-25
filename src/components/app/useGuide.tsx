"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useToast } from "@/components/Toast";
import { guideSeen } from "@/lib/domain/guide";
import { useApp } from "./AppProvider";

type Sheet = ComponentType<{ onClose: () => void }>;

/**
 * The guide of a screen. With `auto` it opens by itself for an account that has not closed it yet. Its code is
 * loaded on demand; when that fails, the automatic opening waits for the next visit and a tap gets an answer.
 */
export function useGuide(auto = false): { open: () => void; sheet: ReactNode } {
  const { vault, store, changeVault } = useApp();
  const toast = useToast();
  const [Guide, setGuide] = useState<Sheet | null>(null);
  const [shown, setShown] = useState(false);
  const asked = useRef(false);
  const unseen = auto && !guideSeen(vault);

  const show = useCallback(async () => {
    const { GuideSheet } = await import("./GuideSheet");
    setGuide(() => GuideSheet);
    setShown(true);
  }, []);

  useEffect(() => {
    if (!unseen || asked.current) return;
    asked.current = true;
    (async () => {
      if (await store.guideClosed()) return; // closed here, only the vault does not know yet
      if (!document.querySelector("dialog[open]")) await show();
    })().catch(() => undefined);
  }, [unseen, store, show]);

  const open = useCallback(() => void show().catch(() => toast("Panduan belum bisa dimuat. Coba lagi saat online ya.")), [show, toast]);
  const close = useCallback(() => {
    setShown(false);
    if (guideSeen(vault)) return;
    // From the code the app start already loaded, so that it also works offline.
    void import("@/lib/client/libs").then((g) => g.closeGuide(changeVault, store)).catch(() => undefined);
  }, [vault, changeVault, store]);

  return { open, sheet: shown && Guide ? <Guide onClose={close} /> : null };
}
