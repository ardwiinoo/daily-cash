"use client";

import Link from "next/link";
import Card from "@/components/ui/Card";
import { categoryById, type Category } from "@/lib/domain/categories";
import { formatRupiah } from "@/lib/domain/money";
import {
  evaluateAlerts,
  targetStatus,
  type TargetStatus,
} from "@/lib/domain/summary";
import type { Entry } from "@/lib/domain/history";

const level = (s: TargetStatus) =>
  s.over ? "over" : s.ratio >= 0.8 ? "warn" : "ok";

/** Kalimat status lembut untuk kartu (tanpa aturan "sekali per bulan": kartu selalu menampilkan keadaan sekarang). */
export function statusLine(s: TargetStatus): string | null {
  const r = evaluateAlerts({
    scope: "total",
    status: s,
    shown: [],
    fmt: formatRupiah,
  });
  return r.messages[0] ?? null;
}

/** Kartu target bulanan (PRD 8.6): terpakai/target, progres, sisa hari, jatah harian tersisa, perkiraan akhir bulan. */
export default function TargetCard({
  target,
  catTargets,
  categories,
  entries,
  month,
  now,
}: {
  target: number;
  catTargets: Record<string, number>;
  categories: Category[];
  entries: Entry[];
  month: string;
  now: Date;
}) {
  const spent = entries
    .filter((e) => e.type === "out")
    .reduce((a, e) => a + e.amt, 0);
  const st = targetStatus(target, spent, month, now);
  const catRows = Object.entries(catTargets)
    .map(([id, t]) => {
      const c = categoryById(categories, id);
      const used = entries
        .filter((e) => e.type === "out" && e.cat === id)
        .reduce((a, e) => a + e.amt, 0);
      return c ? { c, status: targetStatus(t, used, month, now)!, used } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (!st && catRows.length === 0) {
    return (
      <Card>
        <div className="dc-empty" data-testid="target-empty">
          <h2 className="dc-section-title">Target bulanan</h2>
          <p>
            Belum ada target pengeluaran. Dengan target, Anda melihat sisa jatah
            harian dan diingatkan dengan lembut.
          </p>
          <Link href="/profil#target" className="dc-link" data-testid="target-set-link">
            Atur target di Profil
          </Link>
        </div>
      </Card>
    );
  }

  const line = st ? statusLine(st) : null;
  return (
    <Card>
      <div className="dc-stack" data-testid="target-card">
        <h2 className="dc-section-title">Target bulanan</h2>
        {st && (
          <>
            <p data-testid="target-used">
              <strong>{formatRupiah(st.spent)}</strong> dari{" "}
              {formatRupiah(st.target)}
            </p>
            <progress
              className="dc-progress"
              max={st.target}
              value={Math.min(st.spent, st.target)}
              data-level={level(st)}
              aria-label={`Terpakai ${Math.round(st.ratio * 100)} persen dari target`}
            />
            <p className="dc-subtitle" data-testid="target-pct">
              {Math.round(st.ratio * 100)}% terpakai ·{" "}
              {st.over
                ? `lewat ${formatRupiah(st.spent - st.target)}`
                : `sisa ${formatRupiah(st.remaining)}`}
            </p>
            {st.dailyAllowance !== null && (
              <p data-testid="target-allowance">
                Sisa {st.daysLeft} hari · jatah harian tersisa{" "}
                <strong>{formatRupiah(st.dailyAllowance)}</strong>
              </p>
            )}
            {st.forecast !== null && (
              <p className="dc-subtitle" data-testid="target-forecast">
                Perkiraan akhir bulan: {formatRupiah(st.forecast)}
                {st.forecastOver ? " (di atas target)" : ""}
              </p>
            )}
            {line && (
              <p
                className="dc-soft-note"
                data-level={st.over ? "over" : "warn"}
                role="status"
                data-testid="target-note"
              >
                {line}
              </p>
            )}
          </>
        )}
        {catRows.length > 0 && (
          <div className="dc-stack" data-testid="cat-targets">
            <h3 className="dc-section-title">Per kategori</h3>
            {catRows.map(({ c, status }) => (
              <div
                key={c.id}
                className="dc-stack"
                data-testid={`cat-target-${c.id}`}
              >
                <div className="dc-between">
                  <span>
                    {c.ikon} {c.nama}
                  </span>
                  <span className="dc-legend-num">
                    {formatRupiah(status.spent)} / {formatRupiah(status.target)}
                  </span>
                </div>
                <progress
                  className="dc-progress"
                  max={status.target}
                  value={Math.min(status.spent, status.target)}
                  data-level={level(status)}
                  aria-label={`${c.nama}: ${Math.round(status.ratio * 100)} persen dari target`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
