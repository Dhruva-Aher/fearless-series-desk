"use client";

import { buildWinImpact } from "@/lib/insights/winImpact";
import type { HistoricalDraft } from "@/lib/types";
import { EvidenceChip } from "./EvidenceChip";

export function WinImpactPanel({
  drafts,
  opponentName,
  loading,
}: {
  drafts: HistoricalDraft[];
  opponentName: string;
  loading?: boolean;
}) {
  const impact = buildWinImpact(drafts);

  return (
    <section className="section-anchor space-y-3" aria-labelledby="win-impact-heading">
      <header className="border-b border-[var(--line)] pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Step 1 · Draft calls
        </p>
        <h2
          id="win-impact-heading"
          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-ink"
        >
          How to play {opponentName}
        </h2>
        <p className="mt-1 text-sm text-muted">
          Counts from past drafts between C9 and {opponentName}. They are not predictions.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-muted">Loading opponent drafts…</p>
      ) : impact.rows.length === 0 ? (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          Not enough data yet for a draft call ({impact.draftCount} drafts).
        </p>
      ) : (
        <ul className="space-y-2">
          {impact.rows.map((row) => (
            <li
              key={row.id}
              className={`rounded-sm border px-4 py-3 text-sm ${
                row.lowConfidence
                  ? "border-dashed border-[var(--line-strong)] text-muted"
                  : "border-[var(--line)] bg-white/80 text-ink"
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  {row.lowConfidence ? (
                    <p className="text-xs font-semibold uppercase tracking-wider text-warn">
                      Low confidence · small sample
                    </p>
                  ) : null}
                  <h3 className={row.lowConfidence ? "font-medium" : "font-semibold"}>
                    {row.title}
                  </h3>
                  <p className="mt-1 leading-relaxed">{row.detail}</p>
                  {row.caveat ? <p className="mt-1 text-xs text-muted">{row.caveat}</p> : null}
                </div>
                <div className="shrink-0 sm:text-right">
                  <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
                  <p className="mt-1 text-xs text-muted">{row.basis}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!loading && impact.hidden > 0 ? (
        <p className="text-xs text-muted">
          {impact.hidden} {impact.hidden === 1 ? "call" : "calls"} hidden: fewer than 3 drafts, or
          seen only once.
        </p>
      ) : null}
    </section>
  );
}
