import { formatMonthLabel } from "@/lib/domain/dates";
import { formatRupiah } from "@/lib/domain/money";
import type { MonthPair } from "@/lib/domain/summary";

const W = 320;
const H = 160;
const PAD_X = 8;
const PAD_T = 10;
const PAD_B = 26;

const short = (m: string) => new Intl.DateTimeFormat("id-ID", { month: "short" }).format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1));

/** Pemasukan vs pengeluaran untuk 6 bulan terakhir (batang berpasangan, bergaris tepi). Padanan teks: tabel tersembunyi. */
export default function PairedBars({ pairs }: { pairs: MonthPair[] }) {
  const max = Math.max(1, ...pairs.flatMap((p) => [p.in, p.out]));
  const plotW = W - PAD_X * 2;
  const plotH = H - PAD_T - PAD_B;
  const slot = plotW / pairs.length;
  const bw = Math.min(22, slot * 0.34);
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  const base = PAD_T + plotH;
  const label = `Pemasukan dan pengeluaran ${pairs.length} bulan terakhir: ${pairs.map((p) => `${formatMonthLabel(p.month)} masuk ${formatRupiah(p.in)} keluar ${formatRupiah(p.out)}`).join("; ")}`;
  return (
    <div className="dc-stack" data-chart="paired">
      <svg className="dc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line x1={PAD_X} x2={W - PAD_X} y1={base} y2={base} className="dc-chart-axis" />
        {pairs.map((p, i) => {
          const cx = PAD_X + i * slot + slot / 2;
          return (
            <g key={p.month} data-month={p.month}>
              {p.in > 0 && <rect x={cx - bw - 1} y={y(p.in)} width={bw} height={base - y(p.in)} rx={1} className="dc-ch-mint" data-kind="in" />}
              {p.out > 0 && <rect x={cx + 1} y={y(p.out)} width={bw} height={base - y(p.out)} rx={1} className="dc-ch-rose" data-kind="out" />}
              <text x={cx} y={H - 8} textAnchor="middle" className="dc-chart-text">
                {short(p.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="dc-subtitle">
        <span className="dc-swatch-box" data-color="mint" aria-hidden="true" /> Pemasukan {"  "}
        <span className="dc-swatch-box" data-color="rose" aria-hidden="true" /> Pengeluaran
      </p>
      <div className="dc-sr-only">
        <table data-testid="paired-table">
        <caption>Pemasukan dan pengeluaran per bulan</caption>
        <thead>
          <tr>
            <th>Bulan</th>
            <th>Pemasukan</th>
            <th>Pengeluaran</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map((p) => (
            <tr key={p.month}>
              <td>{formatMonthLabel(p.month)}</td>
              <td>{formatRupiah(p.in)}</td>
              <td>{formatRupiah(p.out)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
