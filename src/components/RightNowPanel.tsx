"use client";

import { championName } from "@/lib/data/champions";
import { DEFAULT_PRIOR_STRENGTH } from "@/lib/analytics/estimate";
import { isGameLocked } from "@/lib/fearless/locks";
import type { RecommendationEvidence } from "@/lib/analytics/evidence";
import { recommend, type RankedCandidate, type RecommendationResult, type RecommendationTarget } from "@/lib/analytics/recommend";
import type { TargetMetrics } from "@/lib/analytics/backtest";
import type { BacktestSummaryArtifact } from "@/lib/data/scout-snapshot";
import type { SeriesState } from "@/lib/types";
import { ScoutSkeleton } from "./ScoutSkeleton";

function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function intervalPrecision(quality: RankedCandidate["quality"]): string {
  switch (quality) {
    case "strong":
      return "narrow interval";
    case "moderate":
      return "moderate interval";
    case "limited":
      return "wide interval";
    case "insufficient":
      return "insufficient data";
  }
}

function validationLine(
  summary: BacktestSummaryArtifact | undefined,
  target: RecommendationTarget,
): string | null {
  if (!summary) return null;
  const metrics = summary.result.test[target];
  const hierarchical = metrics.hierarchical;
  const opponent = metrics.opponent;
  const legacy = metrics.legacy;
  if (hierarchical.decisions === 0) return null;

  const hierarchicalRate = hierarchical.top1.rate;
  const opponentRate = opponent.top1.rate;
  const legacyRate = legacy.top1.rate;
  const conclusion = hierarchicalRate > opponentRate && hierarchicalRate > legacyRate
    ? "highest of these three top-1 rates in this small test"
    : hierarchicalRate < opponentRate && hierarchicalRate < legacyRate
      ? "below both baselines in this small test"
      : hierarchicalRate === opponentRate && hierarchicalRate === legacyRate
        ? "tied with both baselines in this small test"
        : "mixed against these baselines in this small test";
  const format = (model: TargetMetrics) =>
    `${model.top1.hits}/${model.decisions} (${percent(model.top1.rate)})`;

  return `Untouched test top-1 hit rate (full-game set membership, not next action): hierarchical ${format(hierarchical)}; opponent frequency ${format(opponent)}; legacy ${format(legacy)}. Hierarchical is ${conclusion}; this does not establish coaching value.`;
}

function contextLabel(candidate: RankedCandidate, patch: string, gameIndex: number): string {
  switch (candidate.evidenceLevel) {
    case "opponent-patch-game":
      return `Opponent-specific · Patch ${patch} · Game ${gameIndex}`;
    case "opponent-game":
      return `Opponent-specific · Game ${gameIndex} · all patches`;
    case "opponent-patch":
      return `Opponent-specific · Patch ${patch} · all games`;
    case "opponent-all":
      return "Opponent-specific · all sampled patches and games";
    case "c9-matchup-baseline":
      return "C9 cross-opponent matchup baseline only";
  }
}

function RecommendationCard({
  target,
  result,
  patch,
  gameIndex,
  backtestSummary,
}: {
  target: RecommendationTarget;
  result: RecommendationResult;
  patch: string;
  gameIndex: number;
  backtestSummary?: BacktestSummaryArtifact;
}) {
  const heading = target === "pick" ? "Opponent pick signal" : "Opponent ban signal";
  if (result.status === "abstain") {
    return (
      <article className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{heading}</h3>
        <p className="mt-1 text-sm text-muted">{result.message}</p>
      </article>
    );
  }

  const { candidate } = result;
  const headline = candidate.disposition === "likely"
    ? "Smoothed estimate favors this behavior (not calibrated)"
    : "Above-baseline historical preference; not a likely-event claim";
  const validation = validationLine(backtestSummary, target);

  return (
    <article className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{heading}</h3>
          <p className="mt-1 text-base font-semibold text-ink">
            {target === "pick" ? "Pick pattern" : "Ban pattern"}: {championName(candidate.championId)}
          </p>
          <p className="mt-1 text-xs font-medium text-muted">{headline}</p>
        </div>
        <span className="rounded-sm border border-[var(--line)] px-2 py-1 text-xs font-semibold text-ink">
          {intervalPrecision(candidate.quality)}
        </span>
      </header>

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Observed in relevant context · eligible drafts</dt>
          <dd className="font-medium text-ink">
            {candidate.count}/{candidate.opportunities} eligible · raw {candidate.rawCount}/{candidate.rawOpportunities}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Opportunity definition</dt>
          <dd className="font-medium text-ink">{candidate.opportunityDefinition}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Beta-smoothed estimate · 95% Wilson interval for observed rate</dt>
          <dd className="font-medium text-ink">
            {percent(candidate.estimatedLikelihood ?? 0)} ({percent(candidate.uncertainty?.lower ?? 0)}–{percent(candidate.uncertainty?.upper ?? 1)})
          </dd>
        </div>
        {candidate.baselineRate !== null && candidate.baselineInterval && (
          <div>
            <dt className="text-xs text-muted">Other C9 matchups · population baseline</dt>
            <dd className="font-medium text-ink">
              {candidate.baselineCount}/{candidate.baselineOpportunities} · {percent(candidate.baselineRate)}
              {" "}(95% Wilson {percent(candidate.baselineInterval.lower)}–{percent(candidate.baselineInterval.upper)})
            </dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted">Evidence scope</dt>
          <dd className="font-medium text-ink">
            {contextLabel(candidate, patch, gameIndex)}{candidate.fallbackUsed ? " · broader fallback" : ""}
          </dd>
        </div>
      </dl>
      {validation ? (
        <p className="mt-3 border-l-2 border-[var(--warn)] pl-3 text-xs text-muted">
          {validation}
        </p>
      ) : null}
      {candidate.dateRange.from && candidate.dateRange.to ? (
        <p className="mt-2 text-xs text-muted">
          Sample dates: {candidate.dateRange.from}–{candidate.dateRange.to}; estimates are not calibrated forecasts.
        </p>
      ) : null}
      <details className="mt-2 text-xs text-muted">
        <summary className="touch-target cursor-pointer font-medium text-ink">Limits and alternatives</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{candidate.opportunityDefinition}</li>
          {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
          {result.alternatives.length > 0 ? (
            result.alternatives.map((alternative) => (
              <li key={alternative.championId}>
                Alternative {championName(alternative.championId)}: {alternative.count}/{alternative.opportunities} eligible;
                estimate {percent(alternative.estimatedLikelihood ?? 0)}.
              </li>
            ))
          ) : (
            <li>No other candidate cleared the same evidence rule.</li>
          )}
        </ul>
      </details>
      {backtestSummary ? (
        <details className="mt-2 text-xs text-muted">
          <summary className="touch-target cursor-pointer font-medium text-ink">Historical validation · untouched test</summary>
          <div className="mt-2 space-y-1">
            <p>
              Target: any opponent {target === "pick" ? "pick" : "ban"} in a game lineup, not the next draft action.
              Test period {backtestSummary.result.test.period.from}–{backtestSummary.result.test.period.to}; {backtestSummary.result.test.period.seriesCount} held-out series.
            </p>
            <p>
              Hierarchical top-1: {backtestSummary.result.test[target].hierarchical.top1.hits}/
              {backtestSummary.result.test[target].hierarchical.decisions} ({percent(backtestSummary.result.test[target].hierarchical.top1.rate)}).
              Opponent-frequency baseline: {backtestSummary.result.test[target].opponent.top1.hits}/
              {backtestSummary.result.test[target].opponent.decisions} ({percent(backtestSummary.result.test[target].opponent.top1.rate)}).
              Legacy baseline: {backtestSummary.result.test[target].legacy.top1.hits}/
              {backtestSummary.result.test[target].legacy.decisions} ({percent(backtestSummary.result.test[target].legacy.top1.rate)}).
            </p>
            <p>
              Hierarchical call coverage {percent(backtestSummary.result.test[target].hierarchical.callCoverage)}
              ({backtestSummary.result.test[target].hierarchical.headlineCalls}/{backtestSummary.result.test[target].hierarchical.decisions});
              when called, {backtestSummary.result.test[target].hierarchical.headlineHits}/
              {backtestSummary.result.test[target].hierarchical.headlineCalls} matched the held-out game.
              This is a small C9-matchup sample, not proof of coaching or win impact.
            </p>
            {backtestSummary.result.test[target].hierarchical.top1.seriesBootstrap95 ? (
              <p>
                Hierarchical top-1 series-bootstrap 95% interval: {percent(backtestSummary.result.test[target].hierarchical.top1.seriesBootstrap95.lower)}–
                {percent(backtestSummary.result.test[target].hierarchical.top1.seriesBootstrap95.upper)}.
              </p>
            ) : null}
          </div>
        </details>
      ) : null}
    </article>
  );
}

export function RightNowPanel({
  state,
  evidence,
  priorStrength = DEFAULT_PRIOR_STRENGTH,
  backtestSummary,
  loading,
}: {
  state: SeriesState;
  evidence?: RecommendationEvidence | null;
  priorStrength?: number;
  backtestSummary?: BacktestSummaryArtifact;
  loading?: boolean;
}) {
  const locked = isGameLocked(state, state.activeGameIndex);
  const pickResult = !loading && evidence ? recommend(evidence, state, "pick", priorStrength) : null;
  const banResult = !loading && evidence ? recommend(evidence, state, "ban", priorStrength) : null;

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
          Separate pick and ban behavior estimates; historical association is not a claim that a ban changes match outcomes.
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : locked ? (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          Game {state.activeGameIndex} is locked; choose an unlocked game for a current recommendation.
        </p>
      ) : pickResult && banResult ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <RecommendationCard
            target="pick"
            result={pickResult}
            patch={state.patch}
            gameIndex={state.activeGameIndex}
            backtestSummary={backtestSummary}
          />
          <RecommendationCard
            target="ban"
            result={banResult}
            patch={state.patch}
            gameIndex={state.activeGameIndex}
            backtestSummary={backtestSummary}
          />
        </div>
      ) : (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          No validated recommendation evidence is available for this opponent.
        </p>
      )}
    </section>
  );
}