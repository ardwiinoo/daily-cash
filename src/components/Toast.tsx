"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Toast.module.css";

const DURATION_MS = 4000;
/** A toast with an action (undo) stays long enough to be reached. */
export const ACTION_DURATION_MS = 6000;

export type ToastAction = { label: string; onClick: () => void };
type Show = (message: string, action?: ToastAction) => void;
const Ctx = createContext<Show>(() => undefined);

export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<ToastAction | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback<Show>((m, a) => {
    setMessage(m);
    setAction(a);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setMessage("");
      setAction(undefined);
    }, a ? ACTION_DURATION_MS : DURATION_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={show}>
      {children}
      {/* The live region always exists so screen readers announce text inserted into it. */}
      <div role="status" aria-live="polite" className={styles.region}>
        {message ? (
          <p className={styles.toast}>
            <span>{message}</span>
            {action ? (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  clearTimeout(timer.current);
                  setMessage("");
                  setAction(undefined);
                  action.onClick();
                }}
              >
                {action.label}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
    </Ctx.Provider>
  );
}
