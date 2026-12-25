"use client";

import { useEffect, useState } from "react";
import palette from "@/components/palette.module.css";
import type { Category } from "@/lib/domain/categories";
import { type SliceTone, toneFor } from "@/lib/domain/look";
import styles from "./badge.module.css";

type Shapes = { SHAPES: Record<string, string>; iconFor: (c: { name: string; icon?: unknown }) => string };
let ready: Shapes | null = null;
let loading: Promise<void> | null = null;

/** Icon shapes come after the first paint. If they never come, names and colors are enough. */
function useShapes(): Shapes | null {
  const [shapes, setShapes] = useState(ready);
  useEffect(() => {
    if (shapes) return;
    let alive = true;
    loading ??= Promise.all([import("@/lib/icons/shapes"), import("@/lib/icons/list")]).then(
      ([a, b]) => void (ready = { SHAPES: a.SHAPES, iconFor: b.iconFor }),
      () => void (loading = null),
    );
    void loading.then(() => alive && setShapes(ready));
    return () => {
      alive = false;
    };
  }, [shapes]);
  return shapes;
}

export function Shape({ icon, className }: { icon: string; className?: string }) {
  const shapes = useShapes();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      {shapes ? <path d={shapes.SHAPES[icon]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}

type Look = { name: string; icon?: string };

/** The round picture of a category. Decorative: the name always stands next to it. */
export function Badge({ look, tone, small }: { look: Look | null; tone: SliceTone; small?: boolean }) {
  const shapes = useShapes();
  const icon = shapes ? (look ? shapes.iconFor(look) : tone === "rest" ? "circle-ellipsis" : "tag") : "";
  return (
    <span className={`${styles.badge} ${small ? styles.small : ""} ${palette[tone]}`} data-icon={icon || undefined} data-tone={tone} aria-hidden="true">
      <Shape icon={icon} className={styles.glyph} />
    </span>
  );
}

/** The same by category id, for lists that only know the id. */
export function CategoryBadge({ cats, id, small }: { cats: Category[]; id: string; small?: boolean }) {
  const c = cats.find((x) => x.id === id) ?? null;
  return <Badge look={c} tone={c ? toneFor(cats, id) : "none"} small={small} />;
}
