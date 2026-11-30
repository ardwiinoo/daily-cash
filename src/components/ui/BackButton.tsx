import Link from "next/link";
import { ChevronLeftIcon } from "./Icons";

/** Tombol kembali ke halaman induk: chevron + label, bentuk pil, target sentuh 44 px, tanpa garis bawah. */
export default function BackButton({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="dc-back" data-testid="back-button">
      <ChevronLeftIcon />
      <span>{children}</span>
    </Link>
  );
}
