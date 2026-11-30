"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/domain/money";
import { OTHER_ID, type Slice } from "@/lib/domain/summary";

const C = 60; // pusat
const R_OUT = 56;
const R_IN = 41; // lubang cukup lebar untuk nominal besar (mis. 99.200.000)
const TAU = Math.PI * 2;

const pt = (r: number, a: number) => `${(C + r * Math.cos(a)).toFixed(3)} ${(C + r * Math.sin(a)).toFixed(3)}`;

/** Irisan cincin dari sudut a0 ke a1 (radian, mulai dari atas). Irisan 100% digambar sebagai cincin penuh. */
function slicePath(a0: number, a1: number): string {
  if (a1 - a0 >= TAU - 1e-6) {
    return `M ${C - R_OUT} ${C} a ${R_OUT} ${R_OUT} 0 1 0 ${R_OUT * 2} 0 a ${R_OUT} ${R_OUT} 0 1 0 ${-R_OUT * 2} 0 Z M ${C - R_IN} ${C} a ${R_IN} ${R_IN} 0 1 1 ${R_IN * 2} 0 a ${R_IN} ${R_IN} 0 1 1 ${-R_IN * 2} 0 Z`;
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${pt(R_OUT, a0)} A ${R_OUT} ${R_OUT} 0 ${large} 1 ${pt(R_OUT, a1)} L ${pt(R_IN, a1)} A ${R_IN} ${R_IN} 0 ${large} 0 ${pt(R_IN, a0)} Z`;
}

const href = (month: string, s: Slice) => `/riwayat?bulan=${month}&tipe=out${s.id === OTHER_ID ? "" : `&kategori=${encodeURIComponent(s.id)}`}`;

/**
 * Donat pengeluaran per kategori. Tidak mengandalkan warna saja: setiap irisan bergaris tepi gelap 1,5 px,
 * dan daftar di bawahnya memuat nama, nominal, dan persen sebagai teks. Ketuk irisan/baris = buka Riwayat terfilter.
 */
export default function DonutChart({ slices, total, month }: { slices: Slice[]; total: number; month: string }) {
  const router = useRouter();
  const arcs = slices.map((s, i) => {
    const before = slices.slice(0, i).reduce((a, x) => a + x.amt, 0);
    const a0 = (before / total) * TAU - Math.PI / 2;
    const a1 = ((before + s.amt) / total) * TAU - Math.PI / 2;
    return { s, d: slicePath(a0, a1) };
  });
  const summary = slices.map((s) => `${s.nama} ${s.pct} persen`).join(", ");
  return (
    <div className="dc-stack" data-chart="donut">
      <svg className="dc-chart dc-donut" viewBox="0 0 120 120" role="img" aria-label={`Donat pengeluaran per kategori: ${summary}`}>
        {arcs.map(({ s, d }) => (
          // Irisan bisa diketuk/diklik, tetapi tidak menjadi kontrol fokus (tidak boleh ada kontrol di dalam role="img");
          // pengguna papan ketik dan pembaca layar memakai daftar tautan di bawah chart.
          <path key={s.id} d={d} className={`dc-ch-slice dc-ch-${s.warna}`} fillRule="evenodd" onClick={() => router.push(href(month, s))} data-testid={`arc-${s.id}`} />
        ))}
        <text x={C} y={C - 2} textAnchor="middle" className="dc-chart-text">
          Pengeluaran
        </text>
        <text x={C} y={C + 12} textAnchor="middle" className="dc-chart-strong">
          {formatRupiah(total).replace("Rp ", "")}
        </text>
      </svg>
      <ul className="dc-legend" data-testid="donut-legend">
        {slices.map((s) => (
          <li key={s.id}>
            <Link href={href(month, s)} data-testid={`slice-${s.id}`}>
              <span className="dc-dot" data-color={s.warna} aria-hidden="true" />
              <span className="dc-legend-name">{s.nama}</span>
              <span className="dc-legend-num">{formatRupiah(s.amt)}</span>
              <span className="dc-legend-num" aria-label={`${s.pct} persen`}>
                {s.pct}%
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
