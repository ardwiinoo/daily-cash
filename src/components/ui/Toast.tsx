"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type ToastOptions = {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** milidetik; bawaan 5000 (Urungkan 5 detik, PRD 8.2) */
  duration?: number;
};

type ToastItem = ToastOptions & { id: number };
type Ctx = { toast: (o: ToastOptions) => void };

const ToastContext = createContext<Ctx | null>(null);

export function useToast(): Ctx {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>");
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setItem(null);
  }, []);

  const toast = useCallback(
    (o: ToastOptions) => {
      if (timer.current) clearTimeout(timer.current);
      const id = ++seq.current;
      setItem({ ...o, id });
      timer.current = setTimeout(() => setItem((cur) => (cur?.id === id ? null : cur)), o.duration ?? 5000);
    },
    [],
  );

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="dc-toast-region" role="status" aria-live="polite">
        {item && (
          <div key={item.id} className="dc-toast">
            <span>{item.message}</span>
            {item.actionLabel && (
              <button
                type="button"
                className="dc-toast-action"
                onClick={() => {
                  item.onAction?.();
                  dismiss();
                }}
              >
                {item.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
