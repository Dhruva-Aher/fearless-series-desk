"use client";

import { championName } from "@/lib/data/champions";
import { pct } from "@/lib/format";
import { confidenceFor } from "@/lib/insights/confidence";
import { buildTendencyShifts } from "@/lib/insights/tendencyShifts";
import type { TendencyPack } from "@/lib/types";
import { EvidenceChip } from "./EvidenceChip";
import { ScoutSkeleton } from "./ScoutSkeleton";

export function TendencyPanel({
  pack,
  loading,
  suppressedMessage,
}: {
  pack: TendencyPack;
  loading?: boolean;
  suppressedMessage?: string;
}) {
  const shifts = buildTendencyShifts(pack.topPicks);
  const answers = pack.answersAfterBan
    .filter((row) => confidenceFor(row.count, row.sampleSize) !== "hidden")
    .slice(0, 5);

  return (
    <section className="section-anchor rise-in space-y-5" aria-labelledby="tendencies-heading">
      <header className="flex flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
            Step 1 · Opponent tendencies
          </p>
          <h2
            id="tendencies-heading"
            className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-ink"
          >
            What they ban and pick
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Every rate includes its count and sample. Patterns need at least 3 drafts
            and 2 sightings; fewer than 5 drafts or exactly 2 sightings are labeled
            low confidence.
          </p>
        </div>
        <p className="text-sm leading-relaxed text-muted sm:max-w-xs sm:text-right">
          {loading
            ? "Loading draft sample…"
            : suppressedMessage
              ? suppressedMessage
              : `${pack.matchCount} drafts${
                  pack.dateRange.from
                    ? ` · ${pack.dateRange.from === pack.dateRange.to || !pack.dateRange.to ? pack.dateRange.from : `${pack.dateRange.from} → ${pack.dateRange.to}`}`
                    : ""
                }${pack.patchFilter !== "all" ? ` · patch ${pack.patchFilter}` : " · all patches"}`}
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : suppressedMessage ? (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          {suppressedMessage}
        </p>
      ) : pack.matchCount === 0 ? (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          No drafts in this sample. Choose another opponent or patch window.
        </p>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <TendencyList
              title="Priority bans"
              meaning="Champions this opponent bans most often."
              rows={pack.topBans}
            />
            <TendencyList
              title="Priority picks"
              meaning="Champions this opponent plays most often."
              rows={pack.topPicks}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <TendencyList
              title="Blind / early priorities"
              meaning="Heuristic: the first two picks in their draft."
              rows={pack.blindPriorities}
            />
            <div>
              <h3 className="text-sm font-semibold text-ink">Ban → pick set</h3>
              <p className="mb-2 text-sm text-muted">
                Opponent picks in games where we banned one of their common champions;
                this is same-game co-occurrence, not a next-pick prediction.
                Sample is the number of drafts where we banned that champion.
              </p>
              {answers.length === 0 ? (
                <p className="text-sm text-muted">
                  Not enough repeated ban samples yet to show reliable answers.
                </p>
              ) : (
                <ul className="space-y-2">
                  {answers.map((row) => {
                      const low = confidenceFor(row.count, row.sampleSize) === "low";
                      return (
                        <li
                          key={`${row.bannedChampionId}-${row.answerChampionId}`}
                          className="flex flex-col gap-2 border-b border-line py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <span>
                            <span className="text-muted">When we ban </span>
                            <strong>{championName(row.bannedChampionId)}</strong>
                            <span className="text-muted">, they also pick </span>
                            <strong>{championName(row.answerChampionId)}</strong>
                            {low ? (
                              <span className="ml-2 text-xs font-semibold text-warn">
                                Low confidence
                              </span>
                            ) : null}
                          </span>
                          <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
                        </li>
                      );
                    })}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-sm border border-line-strong bg-surface-raised px-4 py-3">
            <h3 className="mb-2 text-sm font-semibold text-ink">
              Fearless later-game shifts
            </h3>
            <p className="mb-2 text-sm text-muted">
              Pick rises of at least 15 points from Game 1 to Games 3–5, after early
              picks are spent. Both samples need at least 3 drafts.
            </p>
            {shifts.length === 0 ? (
              <p className="text-sm text-muted">
                No pick shifts meet the rise and confidence thresholds.
              </p>
            ) : (
              <ul className="space-y-2 text-sm leading-relaxed text-ink/90">
                {shifts.map((shift) => (
                  <li key={shift.championId} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{championName(shift.championId)} rises:</span>
                    <span className="text-muted">
                      G1 {shift.game1.count}/{shift.game1.sampleSize} ({pct(shift.game1.rate)})
                      {" → "}
                      G3–5 {shift.later.count}/{shift.later.sampleSize} ({pct(shift.later.rate)})
                    </span>
                    {shift.lowConfidence ? (
                      <span className="text-xs font-semibold text-warn">Low confidence</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function TendencyList({
  title,
  meaning,
  rows,
}: {
  title: string;
  meaning: string;
  rows: TendencyPack["topBans"];
}) {
  const visibleRows = rows
    .filter((row) => confidenceFor(row.count, row.sampleSize) !== "hidden")
    .slice(0, 6);

  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mb-2 text-sm text-muted">{meaning}</p>
      {visibleRows.length === 0 ? (
        <p className="text-sm text-muted">
          {rows.length === 0
            ? "No champions in this list yet."
            : "No repeated patterns yet. Fewer than 3 drafts or a single sighting are hidden."}
        </p>
      ) : (
        <ul className="space-y-2">
          {visibleRows.map((row) => {
            const low = confidenceFor(row.count, row.sampleSize) === "low";
            const later = ([3, 4, 5] as const).flatMap((gameIndex) => {
              const bucket = row.byGameIndex[gameIndex];
              if (!bucket || confidenceFor(bucket.count, bucket.sampleSize) === "hidden") {
                return [];
              }
              const bucketLow = confidenceFor(bucket.count, bucket.sampleSize) === "low";
              return [
                `G${gameIndex} ${bucket.count}/${bucket.sampleSize} (${pct(bucket.rate)})${bucketLow ? " · Low confidence" : ""}`,
              ];
            });

            return (
              <li key={row.championId}>
                <div className="flex items-center justify-between gap-3 py-1 text-sm">
                  <span className="min-w-0 font-medium break-words">
                    {championName(row.championId)}
                    {low ? (
                      <span className="ml-2 text-xs font-semibold text-warn">
                        Low confidence
                      </span>
                    ) : null}
                  </span>
                  <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-ink/10"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-cyan"
                    style={{ width: `${Math.max(4, row.rate * 100)}%` }}
                  />
                </div>
                {later.length > 0 ? (
                  <p className="mt-1 text-xs text-muted">Later games: {later.join(" · ")}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
