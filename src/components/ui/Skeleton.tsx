import type { CSSProperties } from "react";

export type SkeletonSize = "xs" | "sm" | "title" | "md" | "row" | "card" | "block" | "hero";

/** Penanda tempat selagi memuat. Tinggi dari token (--skel-*). Dekoratif: disembunyikan dari pembaca layar. */
export default function Skeleton({ width, size = "xs", className = "" }: { width?: CSSProperties["width"]; size?: SkeletonSize; className?: string }) {
  return <div aria-hidden="true" className={`dc-skeleton dc-skel-${size} ${className}`} style={width ? { width } : undefined} />;
}
