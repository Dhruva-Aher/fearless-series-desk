"use client";

import { championName } from "@/lib/data/champions";
import type { RecommendationEvidence } from "@/lib/analytics/evidence";
import {
  recommendWithModel,
  type ModelRanking,
  type PatchFilter,
  type RecommendationModelConfig,
} from "@/lib/analytics/models";
import type { RecommendationTarget } from "@/lib/analytics/recommend";
import type { BacktestSummaryArtifact } from "@/lib/data/scout-snapshot";
import type { SeriesState } from "@/lib/types";
import { ScoutSkeleton } from "./ScoutSkeleton";

function validationMarkup(summary: BacktestSummaryArtifact | undefined, target: RecommendationTarget) {
  if (!summary) return null;
  const metrics = summary.nested[target];
  const selected = metrics.selectedByNestedValidation;
  const baseline = metrics.strongestInnerSelectedSimple;
  const paired = metrics.pairedVsInnerSelectedSimple.top3;
  const interval = paired.seriesBootstrap95;
  const productionSelector = summary.nested[target].strongestInnerSelectedSimple;
  return (
    <details className="mt-3 text-xs text-muted">
      <summary className="touch-target cursor-pointer font-medium text-ink">Rolling-origin validation</summary>
      <div className="mt-2 space-y-1">
        <p>
          Production model selected from the simple-model family: {target === "pick" ? summary.nested.deploymentModelConfig.pickModel : summary.nested.deploymentModelConfig.banModel}.
          {` The rolling simple-only selector scored ${productionSelector.top3.hits}/${productionSelector.decisions} Top-3 hits.`}
        </p>
        <p>
          Full-game set-membership target, not next-action prediction. The full candidate selector scored {selected.top3.hits}/{selected.decisions};
          {` its inner-selected simple comparator scored ${baseline.top3.hits}/${baseline.decisions}.`}
        </p>
        <p>
          Paired Top-3 difference: {paired.meanDifference === null ? "not estimable" : `${(paired.meanDifference * 100).toFixed(1)} percentage points`}
          {interval ? ` (series-bootstrap 95% ${ (interval.lower * 100).toFixed(1)}–${(interval.upper * 100).toFixed(1)} pp)` : ""};
          {` ${paired.decisions} decisions across ${paired.series} outer series.`}
        </p>
        <p>
          Selection used {summary.nested.innerWindowSeries} earlier series with Top-3, MRR and a predefined simplicity tie-break.
          {` Evaluation spans ${summary.nested.period.from}–${summary.nested.period.to}.`}
        </p>
        <p>
          This previously examined historical data is not an untouched future test; the dataset is small and limited to C9 matchups.
          The simple-model comparison family was broadened after an exploratory run; these results are development evidence, not independent confirmation.
          Prospective evaluation is needed, and shortlist overlap does not establish coaching or win impact.
        </p>
      </div>
    </details>
  );
}

function RecommendationCard({
  target,
  ranking,
  backtestSummary,
  onCompareChampion,
}: {
  target: RecommendationTarget;
  ranking: ModelRanking;
  backtestSummary?: BacktestSummaryArtifact;
  onCompareChampion?: (championId: string) => void;
}) {
  const isPick = target === "pick";
  const heading = isPick ? "Opponent pick shortlist" : "Opponent ban shortlist";
  if (ranking.status === "abstain") {
    return (
      <article className="rounded-sm border border-line bg-surface-raised px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{heading}</h3>
        <p className="mt-1 text-sm text-muted">{ranking.message}</p>
      </article>
    );
  }

  return (
    <article className="rounded-sm border border-line bg-surface-raised px-4 py-3">
      <header>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          {`Highest-ranked opponent ${isPick ? "picks" : "bans"}`}
        </h3>
        <p className="mt-1 text-xs text-muted">
          Ranking model: {ranking.modelName}.
        </p>
        <p className="mt-1 text-xs text-muted" data-testid={`${target}-evidence-scope`}>
          {ranking.scope?.label ?? (ranking.patchFilter === "all" ? "Filter: all patches." : `Filter: patch ${ranking.patchFilter}.`)}
        </p>
      </header>

      <ol className="mt-3 space-y-3">
        {ranking.shortlist.map((candidate, index) => (
          <li key={candidate.championId} className="border-b border-line pb-2 last:border-b-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold text-ink">{index + 1}. {championName(candidate.championId)}</p>
              <span className="rounded-sm border border-line px-2 py-1 text-xs font-medium text-muted">
                {candidate.quality === "strong" ? "narrow interval" : candidate.quality === "moderate" ? "moderate interval" : candidate.quality === "limited" ? "wide interval" : "insufficient sample"}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              Observed {candidate.count}/{candidate.opportunities} in the model scope; raw full-game count {candidate.rawCount}/{candidate.rawOpportunities};
              {` independently observed in ${candidate.seriesCount}/${candidate.seriesOpportunities} series (of ${candidate.totalSeries} opponent series).`}
            </p>
            <p className="mt-1 text-xs text-muted">
              {candidate.probabilityComparable ? "Historical rate ranking (not calibrated)" : "Model-specific ranking score, not an event probability"}
              {` · ${candidate.scoreDefinition}.`}
            </p>
            <p className="mt-1 text-xs text-muted">
              {candidate.uncertainty
                ? `95% Wilson interval for series incidence: ${Math.round(candidate.uncertainty.lower * 100)}–${Math.round(candidate.uncertainty.upper * 100)}% (${candidate.seriesCount}/${candidate.seriesOpportunities} series).`
                : `No series-level interval is available (${candidate.seriesCount}/${candidate.seriesOpportunities} supporting series).`}
            </p>
            <p className="mt-1 text-xs text-muted">{candidate.evidenceScope}</p>
            {onCompareChampion ? (
              <button
                type="button"
                className="mt-1 text-xs font-semibold text-cyan-ink underline"
                onClick={() => onCompareChampion(candidate.championId)}
              >
                Compare {championName(candidate.championId)} in What-if
              </button>
            ) : null}
          </li>
        ))}
      </ol>

      {ranking.watchlist.length > 0 ? (
        <details className="mt-3 text-xs text-muted">
          <summary className="touch-target cursor-pointer font-medium text-ink">Opponent-specific watchlist (separate from likelihood ranking)</summary>
          <ul className="mt-2 space-y-1">
            {ranking.watchlist.slice(0, 5).map((candidate) => (
              <li key={candidate.championId}>
                {championName(candidate.championId)}: opponent {candidate.seriesCount}/{candidate.seriesOpportunities} series;
                {` other C9 matchups ${candidate.populationSeriesCount}/${candidate.populationSeriesOpportunities} series`}
                {` (game rows ${candidate.rawCount}/${candidate.rawOpportunities} vs ${candidate.populationCount}/${candidate.populationOpportunities}).`}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {validationMarkup(backtestSummary, target)}
    </article>
  );
}

const DEFAULT_MODEL_CONFIG: RecommendationModelConfig = {
  method: "nested-chronological-top3-v1",
  pickModel: "opponent-raw",
  banModel: "opponent-raw",
  selectionMetric: "top3-hit-then-mrr-then-simplest",
  selectedFromSeries: 0,
  trainedThrough: "",
};

export function RightNowPanel({
  state,
  evidence,
  modelConfig = DEFAULT_MODEL_CONFIG,
  patchFilter = state.patch,
  backtestSummary,
  loading,
  suppressedMessage,
  onCompareChampion,
}: {
  state: SeriesState;
  evidence?: RecommendationEvidence | null;
  modelConfig?: RecommendationModelConfig;
  patchFilter?: PatchFilter;
  backtestSummary?: BacktestSummaryArtifact;
  loading?: boolean;
  suppressedMessage?: string;
  onCompareChampion?: (championId: string) => void;
}) {
  const pickRanking = !loading && evidence
    ? recommendWithModel(evidence, state, "pick", modelConfig, patchFilter)
    : null;
  const banRanking = !loading && evidence
    ? recommendWithModel(evidence, state, "ban", modelConfig, patchFilter)
    : null;

  return (
    <section className="section-anchor space-y-3" aria-labelledby="right-now-heading">
      <header className="border-b border-line pb-3">
        <p className="eyebrow">
          Current series read · Game {state.activeGameIndex} · {patchFilter === "all" ? "All patches" : `Patch ${patchFilter}`}
        </p>
        <h2
          id="right-now-heading"
          className="mt-1 font-display text-xl font-bold tracking-tight text-ink"
        >
          Right now
        </h2>
        <p className="mt-1 text-xs text-muted">
          Pick and ban rankings are separate full-game historical set signals. They do not predict exact draft order or prove that a ban improves outcomes.
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : suppressedMessage ? (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          {suppressedMessage}
        </p>
      ) : pickRanking && banRanking ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <RecommendationCard target="pick" ranking={pickRanking} backtestSummary={backtestSummary} onCompareChampion={onCompareChampion} />
          <RecommendationCard target="ban" ranking={banRanking} backtestSummary={backtestSummary} onCompareChampion={onCompareChampion} />
        </div>
      ) : (
        <p className="rounded-sm border border-line bg-surface-raised px-4 py-3 text-sm text-muted">
          No validated recommendation evidence is available for this opponent.
        </p>
      )}
    </section>
  );
}