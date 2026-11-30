import { formatRupiah } from "@/lib/domain/money";
import type { DayBar } from "@/lib/domain/summary";

const W = 320;
const H = 150;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 24;

/**
 * Batang pengeluaran harian satu bulan, dengan garis rata-rata harian dan (bila ada target) garis jatah harian.
 * Teks padanan: ringkasan di bawah chart dan tabel tersembunyi berisi nilai tiap hari untuk pembaca layar.
 */
export default function DailyBars({ days, average, allowance, total }: { days: DayBar[]; average: number; allowance: number | null; total: number }) {
  const n = days.length;
  const max = Math.max(1, ...days.map((d) => d.amt), average, allowance ?? 0);
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const slot = plotW / n;
  const bw = Math.max(2, slot * 0.7);
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  // label tiap 5 hari + hari terakhir; label kelipatan 5 yang terlalu dekat dengan hari terakhir dibuang (tidak bertumpuk)
  const ticks = days.filter((d) => d.day === 1 || d.day === n || (d.day % 5 === 0 && n - d.day >= 3));
  const withData = days.filter((d) => d.amt > 0);
  const label = `Pengeluaran harian, total ${formatRupiah(total)}. Rata-rata ${formatRupiah(average)} per hari${allowance !== null ? `. Jatah harian ${formatRupiah(allowance)}` : ""}.`;

  return (
    <div className="dc-stack" data-chart="daily">
      <svg className="dc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line x1={PAD_L} x2={W - PAD_R} y1={PAD_T + plotH} y2={PAD_T + plotH} className="dc-chart-axis" />
        {days.map((d, i) =>
          d.amt > 0 ? <rect key={d.day} x={PAD_L + i * slot + (slot - bw) / 2} y={y(d.amt)} width={bw} height={PAD_T + plotH - y(d.amt)} rx={1} className="dc-ch-rose" data-day={d.day} /> : null,
        )}
        {average > 0 && <line x1={PAD_L} x2={W - PAD_R} y1={y(average)} y2={y(average)} className="dc-ch-avg" data-line="avg" />}
        {allowance !== null && allowance > 0 && <line x1={PAD_L} x2={W - PAD_R} y1={y(allowance)} y2={y(allowance)} className="dc-ch-allow" data-line="allow" />}
        {ticks.map((d) => (
          <text key={d.day} x={PAD_L + (d.day - 1) * slot + slot / 2} y={H - 8} textAnchor="middle" className="dc-chart-text">
            {d.day}
          </text>
        ))}
      </svg>
      <p className="dc-subtitle" data-testid="daily-summary">
        <span className="dc-key-line dc-key-avg" aria-hidden="true" /> Rata-rata harian {formatRupiah(average)}
        {allowance !== null && allowance > 0 && (
          <>
            {" · "}
            <span className="dc-key-line dc-key-allow" aria-hidden="true" /> Jatah harian {formatRupiah(allowance)}
          </>
        )}
      </p>
      <div className="dc-sr-only">
        <table>
        <caption>Pengeluaran per hari (hanya hari yang ada pengeluaran)</caption>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Pengeluaran</th>
          </tr>
        </thead>
        <tbody>
          {withData.map((d) => (
            <tr key={d.day}>
              <td>{d.date}</td>
              <td>{formatRupiah(d.amt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
