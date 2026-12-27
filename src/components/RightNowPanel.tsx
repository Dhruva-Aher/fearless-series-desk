"use client";

import { championDisplayNames, championName, normalizeChampName } from "@/lib/data/champions";
import { isRecommendationEligible } from "@/lib/fearless/engine";
import { isGameLocked } from "@/lib/fearless/locks";
import { confidenceFor } from "@/lib/insights/confidence";
import type { WinImpact, WinImpactRow } from "@/lib/insights/winImpact";
import type { SeriesState, TendencyPack } from "@/lib/types";
import { EvidenceChip } from "./EvidenceChip";
import { ScoutSkeleton } from "./ScoutSkeleton";

type Recommendation = {
  /** "ban" is our call; "expect-*" describes what the opponent historically did. */
  action: "ban" | "expect-pick" | "expect-ban";
  championId: string;
  count: number;
  sampleSize: number;
  basis: string;
};

type TendencyCandidate = Recommendation & { rate: number };

function championIdFromPriorityRow(row: WinImpactRow): string | null {
  const match = row.title.match(/^G1 priority: deny (.+)$/);
  if (!match) return null;

  const key = normalizeChampName(match[1]);
  const matches = Object.entries(championDisplayNames())
    .filter(([, name]) => normalizeChampName(name) === key)
    .map(([id]) => id);
  return matches.length === 1 ? matches[0] : null;
}

function winImpactRecommendation(
  impact: WinImpact,
  state: SeriesState,
): Recommendation | null {
  if (state.activeGameIndex !== 1) return null;

  const candidate = impact.rows
    .filter(
      (row) =>
        row.id === "g1-priority" &&
        !row.lowConfidence &&
        confidenceFor(row.count, row.sampleSize) === "solid",
    )
    .map((row) => ({ row, championId: championIdFromPriorityRow(row) }))
    .filter(
      (entry): entry is { row: WinImpactRow; championId: string } =>
        entry.championId !== null &&
        isRecommendationEligible(state, state.activeGameIndex, "ban", entry.championId),
    )
    .sort(
      (a, b) =>
        b.row.count / b.row.sampleSize - a.row.count / a.row.sampleSize ||
        b.row.sampleSize - a.row.sampleSize,
    )[0];

  if (!candidate) return null;
  return {
    action: "ban",
    championId: candidate.championId,
    count: candidate.row.count,
    sampleSize: candidate.row.sampleSize,
    basis: "Game 1 priority deny",
  };
}

function tendencyCandidates(
  pack: TendencyPack,
  gameIndex: SeriesState["activeGameIndex"],
  state: SeriesState,
  gameSpecific: boolean,
): TendencyCandidate[] {
  const candidates: TendencyCandidate[] = [];
  const sources = [
    { rows: pack.topPicks, basis: "pick pattern", action: "expect-pick" as const },
    { rows: pack.topBans, basis: "priority-ban pattern", action: "expect-ban" as const },
  ];

  for (const { rows, basis, action } of sources) {
    for (const row of rows) {
      if (!isRecommendationEligible(state, gameIndex, action, row.championId)) continue;
      const evidence = gameSpecific ? row.byGameIndex[gameIndex] : row;
      if (!evidence || confidenceFor(evidence.count, evidence.sampleSize) !== "solid") {
        continue;
      }

      candidates.push({
        action,
        championId: row.championId,
        count: evidence.count,
        sampleSize: evidence.sampleSize,
        rate: evidence.rate,
        basis: `${gameSpecific ? `Game ${gameIndex}` : "All-game"} ${basis}`,
      });
    }
  }

  return candidates.sort(
    (a, b) =>
      b.rate - a.rate ||
      b.sampleSize - a.sampleSize ||
      a.championId.localeCompare(b.championId) ||
      a.basis.localeCompare(b.basis),
  );
}

function selectRecommendation(
  pack: TendencyPack,
  impact: WinImpact,
  state: SeriesState,
): Recommendation | null {
  if (isGameLocked(state, state.activeGameIndex)) return null;

  const winImpact = winImpactRecommendation(impact, state);
  if (winImpact) return winImpact;

  const currentGame = tendencyCandidates(pack, state.activeGameIndex, state, true)[0];
  const candidate =
    currentGame ?? tendencyCandidates(pack, state.activeGameIndex, state, false)[0];

  return candidate
    ? {
        action: candidate.action,
        championId: candidate.championId,
        count: candidate.count,
        sampleSize: candidate.sampleSize,
        basis: candidate.basis,
      }
    : null;
}

export function RightNowPanel({
  state,
  pack,
  impact,
  loading,
}: {
  state: SeriesState;
  pack: TendencyPack;
  impact: WinImpact;
  loading?: boolean;
}) {
  const locked = isGameLocked(state, state.activeGameIndex);
  const recommendation = loading ? null : selectRecommendation(pack, impact, state);

  return (
    <section className="section-anchor rise-in space-y-3" aria-labelledby="right-now-heading">
      <header className="border-b border-[var(--line)] pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Current series read · Game {state.activeGameIndex}
        </p>
        <h2
          id="right-now-heading"
          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-ink"
        >
          Right now
        </h2>
        <p className="mt-1 text-sm text-muted">
          One high-confidence call from evidence that is still live in this Fearless series.
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : locked ? (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          Game {state.activeGameIndex} is locked; choose an unlocked game for a current recommendation.
        </p>
      ) : recommendation ? (
        <div className="flex flex-col gap-3 rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Game {state.activeGameIndex} call
            </p>
            <p className="mt-1 text-base font-semibold text-ink">
              {recommendation.action === "ban"
                ? "Ban"
                : recommendation.action === "expect-ban"
                  ? "Expect them to ban"
                  : "Expect them to pick"}{" "}
              {championName(recommendation.championId)}
            </p>
            <p className="mt-1 text-sm text-muted">{recommendation.basis}</p>
          </div>
          <EvidenceChip
            count={recommendation.count}
            sampleSize={recommendation.sampleSize}
          />
        </div>
      ) : (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          No high-confidence move surfaced for this game state.
        </p>
      )}
    </section>
  );
}