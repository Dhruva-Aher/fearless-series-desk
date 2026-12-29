"use client";

import { championName } from "@/lib/data/champions";
import { confidenceFor } from "@/lib/insights/confidence";
import type { SelfScout } from "@/lib/insights/selfScout";
import type { TendencyStat } from "@/lib/types";
import { EvidenceChip } from "./EvidenceChip";
import { ScoutSkeleton } from "./ScoutSkeleton";

export function SelfScoutPanel({
  opponentName,
  scout,
  loading,
  suppressedMessage,
}: {
  opponentName: string;
  scout: SelfScout;
  loading?: boolean;
  suppressedMessage?: string;
}) {
  return (
    <section
      className="section-anchor space-y-4 rounded-sm border-l-4 border-[var(--warn)] bg-warn/5 px-4 py-4"
      aria-labelledby="self-scout-heading"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-warn">
          Step 1 · About Cloud9, not the opponent
        </p>
        <h2
          id="self-scout-heading"
          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-ink"
        >
          C9 Self-Scout: our own patterns an opponent could exploit
        </h2>
        <p className="mt-1 text-sm text-muted">
          Cloud9&apos;s drafts in games against {opponentName} only, not all of Cloud9&apos;s games.
          {loading ? "" : ` ${scout.draftCount} drafts.`}
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : suppressedMessage ? (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          {suppressedMessage}
        </p>
      ) : scout.bans.length + scout.picks.length === 0 ? (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          Not enough data yet to show a C9 pattern ({scout.draftCount} drafts).
        </p>
      ) : (
        <>
          {scout.lowConfidence ? (
            <p className="text-xs font-semibold uppercase tracking-wider text-warn">
              Low confidence · only {scout.draftCount} drafts
            </p>
          ) : null}
          <div className={`grid gap-6 lg:grid-cols-3 ${scout.lowConfidence ? "opacity-75" : ""}`}>
            <OwnList title="We often ban" rows={scout.bans} />
            <OwnList title="We often pick" rows={scout.picks} />
            <OwnList title="We pick early" rows={scout.earlyPicks} />
          </div>

          <div>
            <h3 className="text-sm font-semibold text-ink">Our Game 3+ shifts</h3>
            {scout.shifts === null ? (
              <p className="text-sm text-muted">
                Not enough data yet to compare: {scout.game1Count} Game 1 and {scout.laterCount}{" "}
                Game 3+ drafts (3 of each needed).
              </p>
            ) : scout.shifts.length === 0 ? (
              <p className="text-sm text-muted">
                No repeated pick rises by 15 points or more from Game 1 ({scout.game1Count} drafts)
                to Game 3+ ({scout.laterCount} drafts).
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {scout.shifts.map((s) => (
                  <li
                    key={s.championId}
                    className={`flex flex-wrap items-center gap-2 text-sm ${s.lowConfidence ? "text-muted" : "text-ink"}`}
                  >
                    <span className={s.lowConfidence ? "" : "font-medium"}>
                      We pick {championName(s.championId)} more late
                    </span>
                    <span className="text-muted">Game 1</span>
                    <EvidenceChip {...s.game1} />
                    <span className="text-muted">Game 3+</span>
                    <EvidenceChip {...s.later} />
                    {s.lowConfidence ? (
                      <span className="text-xs text-warn">Low confidence</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted">Champions seen only once are left out.</p>
        </>
      )}
    </section>
  );
}

function OwnList({ title, rows }: { title: string; rows: TendencyStat[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing repeated yet.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {rows.map((row) => {
            const low = confidenceFor(row.count, row.sampleSize) === "low";
            return (
              <li key={row.championId} className="flex items-center justify-between gap-3 text-sm">
                <span className={low ? "text-muted" : "font-medium"}>
                  {championName(row.championId)}
                  {low ? <span className="ml-2 text-xs text-warn">Low confidence</span> : null}
                </span>
                <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
