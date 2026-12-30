"use client";

import { useMemo } from "react";
import { championName } from "@/lib/data/champions";
import { estimateRate } from "@/lib/analytics/estimate";
import { materializeRecommendationEvidence, type RecommendationEvidence } from "@/lib/analytics/evidence";
import { MIN_PUBLIC_GAMES, PUBLIC_SUPPRESSED_MESSAGE } from "@/lib/data/scout-snapshot";
import { pct } from "@/lib/format";
import { ChampionMark } from "./ChampionMark";

/**
 * Permitted public baseline comparison computed strictly from the already-committed
 * 142-game Cloud9 aggregate snapshot (no new GRID records or player identifiers).
 */
export function PublicBaselinePanel({
  opponentName,
  evidence,
  suppressedMessage,
}: {
  opponentName: string;
  evidence?: RecommendationEvidence | null;
  suppressedMessage?: string;
}) {
  const prepared = useMemo(
    () => (evidence && evidence.population && evidence.opponentAll
      ? materializeRecommendationEvidence(evidence)
      : null),
    [evidence],
  );

  if (suppressedMessage) {
    return (
      <section className="border border-line bg-surface px-4 py-3" aria-labelledby="public-baseline-heading">
        <p className="eyebrow">Public snapshot baseline comparison</p>
        <h2 id="public-baseline-heading" className="mt-1 text-base font-semibold text-ink">
          {opponentName} vs tracked Cloud9-opponent baseline
        </h2>
        <p className="mt-2 text-xs text-muted">{suppressedMessage}</p>
      </section>
    );
  }
  if (!prepared) return null;

  const oppGames = prepared.opponentAll.draftCount;
  const oppSeries = prepared.opponentAll.seriesCount;
  const popGames = prepared.population.draftCount;
  const popSeries = prepared.population.seriesCount;

  const rows = Object.keys(prepared.opponentAll.byChampion)
    .map((championId) => {
      const opp = prepared.opponentAll.byChampion[championId];
      const pop = prepared.population.byChampion[championId];
      if (!opp) return null;
      const oppBanCount = opp.bans.rawCount;
      const oppPickCount = opp.picks.rawCount;
      const oppAvail = opp.picks.preDraftOpportunities;
      // Cells under the public minimum are withheld (no opportunities): unknown, not zero.
      if (opp.bans.opportunities <= 0 || !pop || pop.bans.opportunities <= 0) return null;
      const popBanCount = pop.bans.rawCount;
      const oppBanRate = oppGames > 0 ? oppBanCount / oppGames : 0;
      const popBanRate = popBanCount / pop.bans.opportunities;
      return {
        championId,
        oppBanCount,
        oppPickCount: opp.picks.opportunities > 0 ? oppPickCount : null,
        oppAvail,
        oppBanSeries: opp.bans.seriesCount,
        oppBanEst: estimateRate(oppBanCount, oppGames),
        popBanCount,
        popAvail: pop.bans.opportunities,
        popBanRate,
        diffPp: (oppBanRate - popBanRate) * 100,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null && row.oppBanCount >= 2)
    .sort((a, b) => Math.abs(b.diffPp) - Math.abs(a.diffPp) || b.oppBanCount - a.oppBanCount)
    .slice(0, 6);

  return (
    <section className="border border-line bg-surface px-4 py-3" aria-labelledby="public-baseline-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Public snapshot baseline comparison</p>
          <h2 id="public-baseline-heading" className="mt-1 text-base font-semibold text-ink">
            {opponentName} vs tracked Cloud9-opponent baseline
          </h2>
        </div>
        <span className="border border-line-strong bg-surface-raised px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Verified historical aggregate
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Opponent scope: {oppGames} games / {oppSeries} independent series.
        Comparison baseline (other tracked opponents in the committed C9 snapshot): {popGames} games / {popSeries} series.
        Separate denominators are preserved; differences are descriptive sample gaps, not predictive probabilities.
      </p>
      {oppGames < MIN_PUBLIC_GAMES || popGames < MIN_PUBLIC_GAMES || rows.length === 0 ? (
        <p className="mt-2 text-xs text-faint">
          {oppGames < MIN_PUBLIC_GAMES
            ? PUBLIC_SUPPRESSED_MESSAGE
            : `Insufficient evidence: at least ${MIN_PUBLIC_GAMES} games in both opponent and baseline populations and repeated bans are required before showing baseline gaps.`}
        </p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <li key={row.championId} className="border border-line bg-surface-raised px-3 py-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <ChampionMark championId={row.championId} size="sm" />
                <span>{championName(row.championId)}</span>
                <span className={`ml-auto tabular-nums ${row.diffPp >= 0 ? "text-cyan-ink" : "text-muted"}`}>
                  {row.diffPp >= 0 ? "+" : ""}{row.diffPp.toFixed(1)} pp
                </span>
              </div>
              <p className="mt-1 text-muted tabular-nums">
                Ban {row.oppBanCount}/{oppGames} ({pct(row.oppBanEst.observedRate ?? 0)})
                {row.oppBanEst.interval ? ` · 95% CI ${pct(row.oppBanEst.interval.lower)}–${pct(row.oppBanEst.interval.upper)}` : ""}
              </p>
              <p className="text-faint tabular-nums">
                Baseline {row.popBanCount}/{row.popAvail} ({pct(row.popBanRate)}) · {row.oppBanSeries > 0 ? `${row.oppBanSeries} series` : "series count withheld"} · {row.oppPickCount === null ? "Picks withheld (small count)" : `Pick ${row.oppPickCount}/${row.oppAvail} pre-draft available`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
