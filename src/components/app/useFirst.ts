"use client";

import { useEffect, useState } from "react";

/** Longer than the last staggered entrance, after which new content appears without a show. */
const ENTRANCE_MS = 700;

/** True from the start until the first content has entered. Later changes of the data are not animated. */
export function useFirst(arrived: boolean): boolean {
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (!arrived) return;
    const t = setTimeout(() => setFirst(false), ENTRANCE_MS);
    return () => clearTimeout(t);
  }, [arrived]);
  return first;
}
