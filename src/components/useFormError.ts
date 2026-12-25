"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One problem at a time, at the field it belongs to, or for the whole form when no field is named.
 * Put `ref` on the element around the fields: the first wrong one gets the focus.
 */
export function useFormError<K extends string>() {
  const [error, setError] = useState<{ text: string; at?: K } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error?.at) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus();
  }, [error]);
  return {
    ref,
    fail: (text: string, at?: K) => setError({ text, at }),
    clear: () => setError(null),
    /** The message for one field. */
    at: (k: K) => (error?.at === k ? error.text : undefined),
    /** A message that belongs to no field. */
    general: error && !error.at ? error.text : "",
  };
}
