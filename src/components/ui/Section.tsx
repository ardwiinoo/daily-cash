import type { ReactNode } from "react";

/** Bagian halaman dengan judul. Jarak antarbagian dan isi diatur token (tidak ada margin acak di halaman). */
export default function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="dc-section" aria-labelledby={id}>
      <h2 id={id} className="dc-section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}
