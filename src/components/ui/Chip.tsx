import type { ButtonHTMLAttributes } from "react";

export type PastelColor = "mint" | "rose" | "lavender" | "butter" | "sky" | "peach" | "sage" | "pink";

/**
 * Chip pilihan. Aktif = isi pastel + garis tepi 1,5 px berwarna gelap
 * (isi pastel saja nyaris tak terlihat di latar krem; PRD 9.1).
 */
export default function Chip({
  color = "lavender",
  active = false,
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { color?: PastelColor; active?: boolean }) {
  return (
    <button
      type={type}
      aria-pressed={active}
      data-color={color}
      className={`dc-chip ${active ? "dc-chip-active" : ""} ${className}`}
      {...rest}
    />
  );
}
