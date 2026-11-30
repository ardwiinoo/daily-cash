import type { CSSProperties } from "react";

/** Penanda tempat selagi memuat. Dekoratif: disembunyikan dari pembaca layar. */
export default function Skeleton({
  width,
  height,
  className = "",
}: {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  className?: string;
}) {
  return <div aria-hidden="true" className={`dc-skeleton ${className}`} style={{ width, height }} />;
}
