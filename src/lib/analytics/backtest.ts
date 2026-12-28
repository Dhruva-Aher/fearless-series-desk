import { createEmptySeries, isRecommendationEligible } from "@/lib/fearless/engine";
import { confidenceFor } from "@/lib/insights/confidence";
import type { HistoricalDraft, SeriesState } from "@/lib/types";
import { buildEvidenceTable, buildRecommendationEvidence, championIdsInDrafts } from "./evidence";
import type { EvidenceTable } from "./evidence";
import { DEFAULT_PRIOR_STRENGTH } from "./estimate";
import {
  rankByModel,
  RECOMMENDATION_MODEL_IDS,
  SIMPLE_BASELINE_IDS,
  type RecommendationModelConfig,
  type RecommendationModelId,
} from "./models";
import { rankCandidates, recommend, type RecommendationTarget } from "./recommend";

export const BACKTEST_MODELS = ["global", "opponent", "game", "recent", "legacy", "hierarchical"] as const;
export type BacktestModel = (typeof BACKTEST_MODELS)[number];

export interface BacktestPrediction {
  rankedChampionIds: string[];
  callChampionId: string | null;
  probabilities: Array<{ championId: string; estimate: number }>;
  reliabilityTier?: "strong" | "moderate" | "limited" | "insufficient";
}

export interface WalkForwardDecision {
  seriesId: string;
  date: string;
  opponentId: string;
  gameIndex: HistoricalDraft["seriesGameIndex"];
  trainingSeriesIds: string[];
  trainingMatchIds: string[];
  actualPickIds: string[];
  actualBanIds: string[];
  picks: Record<BacktestModel, BacktestPrediction>;
  bans: Record<BacktestModel, BacktestPrediction>;
}

interface SeriesGroup {
  id: string;
  date: string;
  drafts: HistoricalDraft[];
}

export interface SeriesBootstrapInterval {
  lower: number;
  upper: number;
}

export interface TargetMetrics {
  decisions: number;
  candidateCoverage: number;
  targetCandidateCoverage: number;
  callCoverage: number;
  top1: { hits: number; rate: number; seriesBootstrap95: SeriesBootstrapInterval | null };
  top3: { hits: number; rate: number };
  top5: { hits: number; rate: number };
  precisionAt1: number;
  precisionAt3: number;
  precisionAt5: number;
  meanReciprocalRank: number;
  headlineCalls: number;
  headlineHits: number;
  headlinePrecision: number | null;
  brier: { candidateObservations: number; score: number | null };
  calibration: Array<{ bin: string; count: number; meanEstimate: number; observedRate: number }>;
}

export interface MetricDecision<Model extends string = string> {
  seriesId: string;
  actualPickIds: string[];
  actualBanIds: string[];
  picks: Record<Model, BacktestPrediction>;
  bans: Record<Model, BacktestPrediction>;
}

export interface WalkForwardResult {
  method: string;
  data: { games: number; series: number; from: string; to: string; unknownDateSeriesExcluded: number };
  split: { warmupSeries: number; validationSeries: number; testSeries: number };
  priorStrength: number;
  validationBrierByPriorStrength: Record<string, number | null>;
  test: {
    period: { from: string; to: string; seriesCount: number };
    pick: Record<BacktestModel, TargetMetrics>;
    ban: Record<BacktestModel, TargetMetrics>;
    byOpponent: Record<string, Partial<Record<"pick" | "ban", TargetMetrics>>>;
    byGameIndex: Record<string, Partial<Record<"pick" | "ban", TargetMetrics>>>;
  };
}

export function seriesIdFor(draft: HistoricalDraft): string {
  return draft.matchId.replace(/-g[1-5]$/i, "");
}

function isKnownDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function groupSeries(drafts: HistoricalDraft[]): { groups: SeriesGroup[]; unknownDateCount: number } {
  const grouped = new Map<string, HistoricalDraft[]>();
  for (const draft of drafts) {
    const id = seriesIdFor(draft);
    const group = grouped.get(id) ?? [];
    group.push(draft);
    grouped.set(id, group);
  }

  const groups = [...grouped.entries()].map(([id, seriesDrafts]) => {
    const ordered = [...seriesDrafts].sort((a, b) => a.seriesGameIndex - b.seriesGameIndex);
    return {
      id,
      drafts: ordered,
      date: ordered.map((draft) => draft.date).filter(isKnownDate).sort()[0] ?? "",
    };
  });
  const known = groups.filter((group) => group.date).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { groups: known, unknownDateCount: groups.length - known.length };
}

function stateBeforeDraft(draft: HistoricalDraft): SeriesState {
  const base = createEmptySeries({ format: "Bo5", opponentId: draft.opponentId, patch: draft.patch });
  return {
    ...base,
    activeGameIndex: draft.seriesGameIndex,
    spentChampions: [...draft.spentEntering],
    lockedGames: [1, 2, 3, 4, 5].filter((index) => index < draft.seriesGameIndex) as SeriesState["lockedGames"],
  };
}

function legalCandidateIds(
  state: SeriesState,
  candidateIds: string[],
  target: RecommendationTarget,
): string[] {
  const action = target === "pick" ? "expect-pick" : "expect-ban";
  return candidateIds.filter((championId) =>
    isRecommendationEligible(state, state.activeGameIndex, action, championId),
  );
}

function predictionFromScores(
  candidateIds: string[],
  scores: Map<string, number>,
  callEligible: Set<string> | null,
): BacktestPrediction {
  const rankedChampionIds = [...candidateIds].sort(
    (a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || a.localeCompare(b),
  );
  const callChampionId = callEligible
    ? rankedChampionIds.find((championId) => callEligible.has(championId)) ?? null
    : rankedChampionIds[0] ?? null;
  return {
    rankedChampionIds,
    callChampionId,
    probabilities: rankedChampionIds
      .filter((championId) => scores.has(championId))
      .map((championId) => ({ championId, estimate: scores.get(championId)! })),
  };
}

function countFor(table: EvidenceTable, championId: string, target: RecommendationTarget) {
  return table.byChampion[championId]?.[target === "pick" ? "picks" : "bans"];
}

function rankBaseline(
  table: EvidenceTable,
  candidateIds: string[],
  target: RecommendationTarget,
): BacktestPrediction {
  const scores = new Map<string, number>();
  const observed = new Set<string>();
  for (const championId of candidateIds) {
    const counts = countFor(table, championId, target);
    scores.set(championId, counts?.opportunities ? counts.count / counts.opportunities : 0);
    if (counts && counts.count > 0) observed.add(championId);
  }
  return predictionFromScores(candidateIds, scores, observed);
}

function rankLegacy(
  opponentDrafts: HistoricalDraft[],
  candidateIds: string[],
  target: RecommendationTarget,
  gameIndex: HistoricalDraft["seriesGameIndex"],
): BacktestPrediction {
  const gameDrafts = opponentDrafts.filter((draft) => draft.seriesGameIndex === gameIndex);
  const allTable = buildEvidenceTable(opponentDrafts, candidateIds);
  const gameTable = buildEvidenceTable(gameDrafts, candidateIds);
  const useGame = candidateIds.some((championId) => {
    const counts = countFor(gameTable, championId, target);
    return counts && confidenceFor(counts.rawCount, counts.rawOpportunities) === "solid";
  });
  const selectedTable = useGame ? gameTable : allTable;
  const scores = new Map<string, number>();
  const qualified = new Set<string>();
  for (const championId of candidateIds) {
    const counts = countFor(selectedTable, championId, target);
    if (!counts) continue;
    scores.set(championId, counts.rawOpportunities ? counts.rawCount / counts.rawOpportunities : 0);
    if (confidenceFor(counts.rawCount, counts.rawOpportunities) === "solid") qualified.add(championId);
  }
  return predictionFromScores(candidateIds, scores, qualified);
}

function recentDrafts(drafts: HistoricalDraft[], windowSeries = 10): HistoricalDraft[] {
  const groups = groupSeries(drafts).groups.slice(-windowSeries);
  const ids = new Set(groups.map((group) => group.id));
  return drafts.filter((draft) => ids.has(seriesIdFor(draft)));
}

function predictForTarget(
  trainingDrafts: HistoricalDraft[],
  targetDraft: HistoricalDraft,
  priorStrength: number,
): {
  picks: Record<BacktestModel, BacktestPrediction>;
  bans: Record<BacktestModel, BacktestPrediction>;
  state: SeriesState;
} {
  const state = stateBeforeDraft(targetDraft);
  const evidence = buildRecommendationEvidence(trainingDrafts, targetDraft.opponentId);
  const candidateIds = championIdsInDrafts(trainingDrafts);
  const allTraining = buildEvidenceTable(trainingDrafts, candidateIds);
  const opponentTraining = trainingDrafts.filter((draft) => draft.opponentId === targetDraft.opponentId);
  const opponentTable = buildEvidenceTable(opponentTraining, candidateIds);
  const gameTable = buildEvidenceTable(
    opponentTraining.filter((draft) => draft.seriesGameIndex === targetDraft.seriesGameIndex),
    candidateIds,
  );
  const recentTable = buildEvidenceTable(recentDrafts(opponentTraining), candidateIds);

  const buildPredictions = (target: RecommendationTarget): Record<BacktestModel, BacktestPrediction> => {
    const candidates = legalCandidateIds(state, candidateIds, target);
    const hierarchicalRows = rankCandidates(evidence, state, target, priorStrength);
    const newCall = recommend(evidence, state, target, priorStrength);
    const global = rankBaseline(allTraining, candidates, target);
    const opponent = rankBaseline(opponentTable, candidates, target);
    const game = rankBaseline(gameTable, candidates, target);
    const recent = rankBaseline(recentTable, candidates, target);
    const legacy = rankLegacy(opponentTraining, candidates, target, targetDraft.seriesGameIndex);
    const probabilities = new Map(
      hierarchicalRows.flatMap((candidate) =>
        candidate.estimatedLikelihood === null
          ? []
          : [[candidate.championId, candidate.estimatedLikelihood] as const],
      ),
    );
    const rankedHierarchical = predictionFromScores(candidates, probabilities, null);
    const rankedSet = new Set(hierarchicalRows.map((candidate) => candidate.championId));
    rankedHierarchical.rankedChampionIds = [
      ...hierarchicalRows.map((candidate) => candidate.championId),
      ...rankedHierarchical.rankedChampionIds.filter((championId) => !rankedSet.has(championId)),
    ];
    rankedHierarchical.callChampionId =
      newCall.status === "recommendation" ? newCall.candidate.championId : null;
    return {
      global,
      opponent,
      game,
      recent,
      legacy,
      hierarchical: rankedHierarchical,
    };
  };

  return { picks: buildPredictions("pick"), bans: buildPredictions("ban"), state };
}

export function walkForwardDecisions(
  drafts: HistoricalDraft[],
  targetSeriesIds: string[],
  priorStrength = DEFAULT_PRIOR_STRENGTH,
): WalkForwardDecision[] {
  const { groups } = groupSeries(drafts);
  const targetIds = new Set(targetSeriesIds);
  const decisions: WalkForwardDecision[] = [];

  for (const targetGroup of groups.filter((group) => targetIds.has(group.id))) {
    const priorSeries = groups.filter((group) => group.date < targetGroup.date);
    for (const targetDraft of targetGroup.drafts) {
      const earlierInTarget = targetGroup.drafts.filter(
        (draft) => draft.seriesGameIndex < targetDraft.seriesGameIndex,
      );
      const trainingDrafts = [...priorSeries.flatMap((group) => group.drafts), ...earlierInTarget];

      const targetPredictions = predictForTarget(trainingDrafts, targetDraft, priorStrength);

      decisions.push({
        seriesId: targetGroup.id,
        date: targetGroup.date,
        opponentId: targetDraft.opponentId,
        gameIndex: targetDraft.seriesGameIndex,
        trainingSeriesIds: [...new Set(trainingDrafts.map(seriesIdFor))].sort(),
        trainingMatchIds: trainingDrafts.map((draft) => draft.matchId).sort(),
        actualPickIds: [...targetDraft.opponentPicks],
        actualBanIds: [...targetDraft.opponentBans],
        picks: targetPredictions.picks,
        bans: targetPredictions.bans,
      });
    }
  }
  return decisions;
}

function hitAt<Model extends string>(decision: MetricDecision<Model>, target: RecommendationTarget, model: Model, k: number): boolean {
  const actual = new Set(target === "pick" ? decision.actualPickIds : decision.actualBanIds);
  return (target === "pick" ? decision.picks[model] : decision.bans[model])
    .rankedChampionIds.slice(0, k)
    .some((championId) => actual.has(championId));
}

function precisionAt<Model extends string>(
  decision: MetricDecision<Model>,
  target: RecommendationTarget,
  model: Model,
  k: number,
): number {
  const actual = new Set(target === "pick" ? decision.actualPickIds : decision.actualBanIds);
  const ranked = (target === "pick" ? decision.picks[model] : decision.bans[model]).rankedChampionIds.slice(0, k);
  if (ranked.length === 0) return 0;
  return ranked.filter((championId) => actual.has(championId)).length / ranked.length;
}

function reciprocalRank<Model extends string>(decision: MetricDecision<Model>, target: RecommendationTarget, model: Model): number {
  const actual = new Set(target === "pick" ? decision.actualPickIds : decision.actualBanIds);
  const rank = (target === "pick" ? decision.picks[model] : decision.bans[model])
    .rankedChampionIds.findIndex((championId) => actual.has(championId));
  return rank >= 0 ? 1 / (rank + 1) : 0;
}

function bootstrapTop1<Model extends string>(
  decisions: MetricDecision<Model>[],
  target: RecommendationTarget,
  model: Model,
  seed: number,
  repetitions = 500,
): SeriesBootstrapInterval | null {
  if (decisions.length === 0) return null;
  const groups = new Map<string, MetricDecision<Model>[]>();
  for (const decision of decisions) {
    const rows = groups.get(decision.seriesId) ?? [];
    rows.push(decision);
    groups.set(decision.seriesId, rows);
  }
  const clusters = [...groups.values()];
  let state = seed >>> 0;
  const random = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
  const rates: number[] = [];
  for (let iteration = 0; iteration < repetitions; iteration += 1) {
    const sample: MetricDecision<Model>[] = [];
    for (let index = 0; index < clusters.length; index += 1) {
      sample.push(...clusters[Math.floor(random() * clusters.length)]);
    }
    if (sample.length > 0) {
      rates.push(sample.filter((decision) => hitAt(decision, target, model, 1)).length / sample.length);
    }
  }
  rates.sort((a, b) => a - b);
  return {
    lower: rates[Math.floor((rates.length - 1) * 0.025)] ?? 0,
    upper: rates[Math.floor((rates.length - 1) * 0.975)] ?? 0,
  };
}

export function summarizeModel<Model extends string>(
  decisions: MetricDecision<Model>[],
  target: RecommendationTarget,
  model: Model,
  seed = 20261227,
): TargetMetrics {
  const rows = decisions.filter((decision) =>
    target === "pick" ? decision.actualPickIds.length > 0 : decision.actualBanIds.length > 0,
  );
  const denominator = rows.length;
  const top1Hits = rows.filter((decision) => hitAt(decision, target, model, 1)).length;
  const top3Hits = rows.filter((decision) => hitAt(decision, target, model, 3)).length;
  const top5Hits = rows.filter((decision) => hitAt(decision, target, model, 5)).length;
  const callRows = rows.filter((decision) =>
    (target === "pick" ? decision.picks[model] : decision.bans[model]).callChampionId !== null,
  );
  const headlineHits = callRows.filter((decision) => {
    const prediction = target === "pick" ? decision.picks[model] : decision.bans[model];
    return (target === "pick" ? decision.actualPickIds : decision.actualBanIds).includes(
      prediction.callChampionId ?? "",
    );
  }).length;
  const probabilityRows = rows.flatMap((decision) => {
    const prediction = target === "pick" ? decision.picks[model] : decision.bans[model];
    const actual = new Set(target === "pick" ? decision.actualPickIds : decision.actualBanIds);
    return prediction.probabilities.map(({ championId, estimate }) => ({
      estimate,
      observed: actual.has(championId) ? 1 : 0,
    }));
  });
  const brier = probabilityRows.length
    ? probabilityRows.reduce((total, row) => total + (row.estimate - row.observed) ** 2, 0) /
      probabilityRows.length
    : null;
  const bins = Array.from({ length: 10 }, (_, index) => {
    const binRows = probabilityRows.filter((row) => {
      const bin = Math.min(9, Math.floor(row.estimate * 10));
      return bin === index;
    });
    return {
      bin: `${index / 10}-${(index + 1) / 10}`,
      count: binRows.length,
      meanEstimate: binRows.length
        ? binRows.reduce((total, row) => total + row.estimate, 0) / binRows.length
        : 0,
      observedRate: binRows.length
        ? binRows.reduce((total, row) => total + row.observed, 0) / binRows.length
        : 0,
    };
  }).filter((bin) => bin.count > 0);
  const candidateCoverage = rows.length
    ? rows.filter((decision) =>
        (target === "pick" ? decision.picks[model] : decision.bans[model]).rankedChampionIds.length > 0,
      ).length / rows.length
    : 0;
  const targetCandidateCoverage = rows.length
    ? rows.filter((decision) => {
        const actual = target === "pick" ? decision.actualPickIds : decision.actualBanIds;
        const ranked = (target === "pick" ? decision.picks[model] : decision.bans[model]).rankedChampionIds;
        return actual.some((championId) => ranked.includes(championId));
      }).length / rows.length
    : 0;

  return {
    decisions: denominator,
    candidateCoverage,
    targetCandidateCoverage,
    callCoverage: denominator ? callRows.length / denominator : 0,
    top1: {
      hits: top1Hits,
      rate: denominator ? top1Hits / denominator : 0,
      seriesBootstrap95: bootstrapTop1(rows, target, model, seed),
    },
    top3: { hits: top3Hits, rate: denominator ? top3Hits / denominator : 0 },
    top5: { hits: top5Hits, rate: denominator ? top5Hits / denominator : 0 },
    precisionAt1: denominator ? rows.reduce((total, row) => total + precisionAt(row, target, model, 1), 0) / denominator : 0,
    precisionAt3: denominator ? rows.reduce((total, row) => total + precisionAt(row, target, model, 3), 0) / denominator : 0,
    precisionAt5: denominator ? rows.reduce((total, row) => total + precisionAt(row, target, model, 5), 0) / denominator : 0,
    meanReciprocalRank: denominator
      ? rows.reduce((total, row) => total + reciprocalRank(row, target, model), 0) / denominator
      : 0,
    headlineCalls: callRows.length,
    headlineHits,
    headlinePrecision: callRows.length ? headlineHits / callRows.length : null,
    brier: { candidateObservations: probabilityRows.length, score: brier },
    calibration: bins,
  };
}

function validationBrier(decisions: WalkForwardDecision[]): number | null {
  const scores = (["pick", "ban"] as const).flatMap((target) =>
    decisions.flatMap((decision) => {
      const actual = new Set(target === "pick" ? decision.actualPickIds : decision.actualBanIds);
      return decision[target === "pick" ? "picks" : "bans"].hierarchical.probabilities.map(
        ({ championId, estimate }) => (estimate - (actual.has(championId) ? 1 : 0)) ** 2,
      );
    }),
  );
  return scores.length ? scores.reduce((total, score) => total + score, 0) / scores.length : null;
}

export function runWalkForwardBacktest(drafts: HistoricalDraft[]): WalkForwardResult {
  const { groups, unknownDateCount } = groupSeries(drafts);
  const seriesCount = groups.length;
  const warmupSeries = Math.max(1, Math.floor(seriesCount * 0.6));
  const validationSeries = seriesCount >= 3 ? Math.max(1, Math.floor(seriesCount * 0.2)) : 0;
  const warmup = groups.slice(0, warmupSeries);
  const validation = groups.slice(warmupSeries, warmupSeries + validationSeries);
  const test = groups.slice(warmupSeries + validationSeries);
  const priorStrengths = [2, 5, 10, 20];
  const validationBrierByPriorStrength: Record<string, number | null> = {};
  for (const strength of priorStrengths) {
    const decisions = walkForwardDecisions(
      drafts,
      validation.map((group) => group.id),
      strength,
    );
    validationBrierByPriorStrength[String(strength)] = validationBrier(decisions);
  }
  const priorStrength = priorStrengths.reduce((best, strength) => {
    const score = validationBrierByPriorStrength[String(strength)];
    const bestScore = validationBrierByPriorStrength[String(best)];
    if (score === null) return best;
    if (bestScore === null || bestScore === undefined || score < bestScore) return strength;
    return best;
  }, DEFAULT_PRIOR_STRENGTH);
  const testDecisions = walkForwardDecisions(drafts, test.map((group) => group.id), priorStrength);

  const metricsForTarget = (target: "pick" | "ban", rows: WalkForwardDecision[]) =>
    Object.fromEntries(BACKTEST_MODELS.map((model) => [model, summarizeModel(rows, target, model)])) as Record<
      BacktestModel,
      TargetMetrics
    >;
  const byOpponent: WalkForwardResult["test"]["byOpponent"] = {};
  const byGameIndex: WalkForwardResult["test"]["byGameIndex"] = {};
  for (const decision of testDecisions) {
    const opponent = byOpponent[decision.opponentId] ?? {};
    opponent.pick = summarizeModel(testDecisions.filter((row) => row.opponentId === decision.opponentId), "pick", "hierarchical");
    opponent.ban = summarizeModel(testDecisions.filter((row) => row.opponentId === decision.opponentId), "ban", "hierarchical");
    byOpponent[decision.opponentId] = opponent;
    const game = byGameIndex[String(decision.gameIndex)] ?? {};
    const gameRows = testDecisions.filter((row) => row.gameIndex === decision.gameIndex);
    game.pick = summarizeModel(gameRows, "pick", "hierarchical");
    game.ban = summarizeModel(gameRows, "ban", "hierarchical");
    byGameIndex[String(decision.gameIndex)] = game;
  }

  const dates = groups.map((group) => group.date);
  return {
    method: "previously-inspected-chronological-series-holdout-v1",
    data: {
      games: drafts.length,
      series: seriesCount,
      from: dates[0] ?? "",
      to: dates.at(-1) ?? "",
      unknownDateSeriesExcluded: unknownDateCount,
    },
    split: { warmupSeries: warmup.length, validationSeries: validation.length, testSeries: test.length },
    priorStrength,
    validationBrierByPriorStrength,
    test: {
      period: {
        from: test[0]?.date ?? "",
        to: test.at(-1)?.date ?? "",
        seriesCount: test.length,
      },
      pick: metricsForTarget("pick", testDecisions),
      ban: metricsForTarget("ban", testDecisions),
      byOpponent,
      byGameIndex,
    },
  };
}

export const NESTED_INNER_WINDOW_SERIES = 8;
export const NESTED_MINIMUM_PRIOR_SERIES = 20;

const MODEL_TIE_ORDER: readonly RecommendationModelId[] = [
  "opponent-raw",
  "opponent-pre-draft",
  "recent-opponent",
  "opponent-smoothed",
  "hierarchical-posterior-mean",
  "game-shrunk",
  "patch-shrunk",
  "time-decayed",
  "contextual-blend",
  "equal-weight-baseline",
  "hierarchical-no-disposition",
  "hierarchical-no-interval",
  "hierarchical-v1",
];

interface V2WalkForwardDecision extends MetricDecision<RecommendationModelId> {
  date: string;
  opponentId: string;
  gameIndex: HistoricalDraft["seriesGameIndex"];
  trainingSeriesIds: string[];
  trainingMatchIds: string[];
}

interface NestedOuterDecision extends V2WalkForwardDecision {
  selectedPickModel: RecommendationModelId;
  selectedBanModel: RecommendationModelId;
  selectedSimplePickModel: RecommendationModelId;
  selectedSimpleBanModel: RecommendationModelId;
}

export interface PairedDifference {
  decisions: number;
  series: number;
  meanDifference: number | null;
  seriesBootstrap95: SeriesBootstrapInterval | null;
}

export interface NestedTargetEvaluation {
  models: Record<RecommendationModelId, TargetMetrics>;
  selectedByNestedValidation: TargetMetrics;
  strongestInnerSelectedSimple: TargetMetrics;
  modelSelectionCounts: Partial<Record<RecommendationModelId, number>>;
  pairedVsInnerSelectedSimple: {
    top1: PairedDifference;
    top3: PairedDifference;
    meanReciprocalRank: PairedDifference;
    brier: PairedDifference;
  };
  byReliabilityTier: Record<string, { decisions: number; top1: number; top3: number; callCoverage: number }>;
}

export interface NestedBacktestResult {
  method: string;
  primaryMetric: string;
  tieBreakers: string[];
  innerWindowSeries: number;
  minimumPriorSeries: number;
  outerSeries: number;
  decisions: number;
  period: { from: string; to: string };
  pick: NestedTargetEvaluation;
  ban: NestedTargetEvaluation;
  byOpponent: Record<string, { pick: TargetMetrics; ban: TargetMetrics }>;
  byGameIndex: Record<string, { pick: TargetMetrics; ban: TargetMetrics }>;
  deploymentModelConfig: RecommendationModelConfig;
}

function modelPrediction(ranking: ReturnType<typeof rankByModel>): BacktestPrediction {
  return {
    rankedChampionIds: ranking.ranked.map((candidate) => candidate.championId),
    callChampionId: ranking.shortlist[0]?.championId ?? null,
    probabilities: ranking.ranked
      .filter((candidate) => candidate.probabilityComparable && Number.isFinite(candidate.score))
      .map((candidate) => ({ championId: candidate.championId, estimate: candidate.score })),
    reliabilityTier: ranking.shortlist[0]?.quality ?? "insufficient",
  };
}

function predictV2ForDraft(
  trainingDrafts: HistoricalDraft[],
  targetDraft: HistoricalDraft,
): Pick<V2WalkForwardDecision, "picks" | "bans"> {
  const state = stateBeforeDraft(targetDraft);
  const evidence = buildRecommendationEvidence(trainingDrafts, targetDraft.opponentId);
  const predictions = (target: RecommendationTarget) => Object.fromEntries(
    RECOMMENDATION_MODEL_IDS.map((modelId) => [
      modelId,
      modelPrediction(rankByModel(evidence, state, target, modelId, { patchFilter: targetDraft.patch })),
    ]),
  ) as Record<RecommendationModelId, BacktestPrediction>;
  return { picks: predictions("pick"), bans: predictions("ban") };
}

export function nestedWalkForwardDecisions(
  drafts: HistoricalDraft[],
  targetSeriesIds: string[],
): V2WalkForwardDecision[] {
  const { groups } = groupSeries(drafts);
  const targetIds = new Set(targetSeriesIds);
  const decisions: V2WalkForwardDecision[] = [];
  for (const targetGroup of groups.filter((group) => targetIds.has(group.id))) {
    const priorSeries = groups.filter((group) => group.date < targetGroup.date);
    for (const targetDraft of targetGroup.drafts) {
      const earlierInTarget = targetGroup.drafts.filter((draft) => draft.seriesGameIndex < targetDraft.seriesGameIndex);
      const trainingDrafts = [...priorSeries.flatMap((group) => group.drafts), ...earlierInTarget];
      const predictions = predictV2ForDraft(trainingDrafts, targetDraft);
      decisions.push({
        seriesId: targetGroup.id,
        date: targetGroup.date,
        opponentId: targetDraft.opponentId,
        gameIndex: targetDraft.seriesGameIndex,
        trainingSeriesIds: [...new Set(trainingDrafts.map(seriesIdFor))].sort(),
        trainingMatchIds: trainingDrafts.map((draft) => draft.matchId).sort(),
        actualPickIds: [...targetDraft.opponentPicks],
        actualBanIds: [...targetDraft.opponentBans],
        ...predictions,
      });
    }
  }
  return decisions;
}

function selectedModelFor(
  decisions: V2WalkForwardDecision[],
  target: RecommendationTarget,
  candidates: readonly RecommendationModelId[] = RECOMMENDATION_MODEL_IDS,
): RecommendationModelId {
  if (!decisions.length) return "opponent-raw";
  const ranked = candidates.map((modelId) => ({
    modelId,
    metrics: summarizeModel(decisions, target, modelId),
  })).sort((a, b) =>
    b.metrics.top3.rate - a.metrics.top3.rate ||
    b.metrics.meanReciprocalRank - a.metrics.meanReciprocalRank ||
    MODEL_TIE_ORDER.indexOf(a.modelId) - MODEL_TIE_ORDER.indexOf(b.modelId),
  );
  return ranked[0]?.modelId ?? "opponent-raw";
}

function nestedTargetRows(
  rows: NestedOuterDecision[],
  target: RecommendationTarget,
  useSimpleBaseline: boolean,
): MetricDecision<"nested">[] {
  return rows.map((row) => {
    const selectedModel = target === "pick"
      ? (useSimpleBaseline ? row.selectedSimplePickModel : row.selectedPickModel)
      : (useSimpleBaseline ? row.selectedSimpleBanModel : row.selectedBanModel);
    const prediction = target === "pick" ? row.picks[selectedModel] : row.bans[selectedModel];
    return {
      seriesId: row.seriesId,
      actualPickIds: row.actualPickIds,
      actualBanIds: row.actualBanIds,
      picks: { nested: target === "pick" ? prediction : row.picks[row.selectedPickModel] },
      bans: { nested: target === "ban" ? prediction : row.bans[row.selectedBanModel] },
    };
  });
}

function nestedMetricRows(rows: NestedOuterDecision[]): MetricDecision<"nested">[] {
  return rows.map((row) => {
    const pickModel = row.selectedPickModel;
    const banModel = row.selectedBanModel;
    return {
      seriesId: row.seriesId,
      actualPickIds: row.actualPickIds,
      actualBanIds: row.actualBanIds,
      picks: { nested: row.picks[pickModel] },
      bans: { nested: row.bans[banModel] },
    };
  });
}

function pairedScore(
  row: NestedOuterDecision,
  target: RecommendationTarget,
  baseline: boolean,
  metric: "top1" | "top3" | "mrr" | "brier",
): number | null {
  const selectedModel = target === "pick" ? row.selectedPickModel : row.selectedBanModel;
  const baselineModel = target === "pick" ? row.selectedSimplePickModel : row.selectedSimpleBanModel;
  const left = (target === "pick" ? row.picks[selectedModel] : row.bans[selectedModel]);
  const right = (target === "pick" ? row.picks[baselineModel] : row.bans[baselineModel]);
  const actual = new Set(target === "pick" ? row.actualPickIds : row.actualBanIds);
  const rankedScore = (prediction: BacktestPrediction): number => {
    if (metric === "top1") return prediction.rankedChampionIds.slice(0, 1).some((id) => actual.has(id)) ? 1 : 0;
    if (metric === "top3") return prediction.rankedChampionIds.slice(0, 3).some((id) => actual.has(id)) ? 1 : 0;
    const index = prediction.rankedChampionIds.findIndex((id) => actual.has(id));
    return index < 0 ? 0 : 1 / (index + 1);
  };
  const leftPrediction = baseline ? right : left;
  const rightPrediction = baseline ? left : right;
  if (metric !== "brier") return rankedScore(leftPrediction) - rankedScore(rightPrediction);

  const leftProbabilities = new Map(leftPrediction.probabilities.map((row) => [row.championId, row.estimate]));
  const rightProbabilities = new Map(rightPrediction.probabilities.map((row) => [row.championId, row.estimate]));
  const candidateIds = [...leftProbabilities.keys()].filter((id) => rightProbabilities.has(id));
  if (!candidateIds.length) return null;
  const brier = (probabilities: Map<string, number>) => candidateIds.reduce((sum, id) => {
    const error = (probabilities.get(id) ?? 0) - (actual.has(id) ? 1 : 0);
    return sum + error * error;
  }, 0) / candidateIds.length;
  return brier(rightProbabilities) - brier(leftProbabilities);
}

function pairedSeriesBootstrap(
  rows: NestedOuterDecision[],
  target: RecommendationTarget,
  metric: "top1" | "top3" | "mrr" | "brier",
  seed: number,
  repetitions = 1000,
): PairedDifference {
  const differences = rows.flatMap((row) => {
    const value = pairedScore(row, target, false, metric);
    return value === null ? [] : [{ seriesId: row.seriesId, value }];
  });
  const groups = new Map<string, number[]>();
  for (const item of differences) {
    const values = groups.get(item.seriesId) ?? [];
    values.push(item.value);
    groups.set(item.seriesId, values);
  }
  const clusters = [...groups.values()];
  if (!differences.length || !clusters.length) {
    return { decisions: 0, series: 0, meanDifference: null, seriesBootstrap95: null };
  }
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  let state = seed >>> 0;
  const random = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
  const samples: number[] = [];
  for (let repetition = 0; repetition < repetitions; repetition += 1) {
    const values: number[] = [];
    for (let index = 0; index < clusters.length; index += 1) {
      values.push(...clusters[Math.floor(random() * clusters.length)]);
    }
    samples.push(mean(values));
  }
  samples.sort((a, b) => a - b);
  return {
    decisions: differences.length,
    series: clusters.length,
    meanDifference: mean(differences.map((row) => row.value)),
    seriesBootstrap95: {
      lower: samples[Math.floor((samples.length - 1) * 0.025)] ?? 0,
      upper: samples[Math.floor((samples.length - 1) * 0.975)] ?? 0,
    },
  };
}

function summarizeNestedTarget(rows: NestedOuterDecision[], target: RecommendationTarget): NestedTargetEvaluation {
  const models = Object.fromEntries(RECOMMENDATION_MODEL_IDS.map((modelId) => [
    modelId,
    summarizeModel(rows, target, modelId),
  ])) as Record<RecommendationModelId, TargetMetrics>;
  const selectedRows = nestedMetricRows(rows);
  const baselineRows = nestedTargetRows(rows, target, true);
  const selected = summarizeModel(selectedRows, target, "nested");
  const baseline = summarizeModel(baselineRows, target, "nested");
  const modelSelectionCounts: Partial<Record<RecommendationModelId, number>> = {};
  for (const row of rows) {
    const selectedModel = target === "pick" ? row.selectedPickModel : row.selectedBanModel;
    modelSelectionCounts[selectedModel] = (modelSelectionCounts[selectedModel] ?? 0) + 1;
  }
  const byReliabilityTier: NestedTargetEvaluation["byReliabilityTier"] = {};
  for (const row of rows) {
    const prediction = target === "pick"
      ? row.picks[row.selectedPickModel]
      : row.bans[row.selectedBanModel];
    const tier = prediction.reliabilityTier ?? "insufficient";
    const current = byReliabilityTier[tier] ?? { decisions: 0, top1: 0, top3: 0, callCoverage: 0 };
    current.decisions += 1;
    current.top1 += hitAt({ ...row, picks: { nested: prediction }, bans: { nested: prediction } }, target, "nested", 1) ? 1 : 0;
    current.top3 += hitAt({ ...row, picks: { nested: prediction }, bans: { nested: prediction } }, target, "nested", 3) ? 1 : 0;
    current.callCoverage += prediction.callChampionId ? 1 : 0;
    byReliabilityTier[tier] = current;
  }
  for (const tier of Object.keys(byReliabilityTier)) {
    const entry = byReliabilityTier[tier];
    entry.top1 /= entry.decisions;
    entry.top3 /= entry.decisions;
    entry.callCoverage /= entry.decisions;
  }

  return {
    models,
    selectedByNestedValidation: selected,
    strongestInnerSelectedSimple: baseline,
    modelSelectionCounts,
    pairedVsInnerSelectedSimple: {
      top1: pairedSeriesBootstrap(rows, target, "top1", 20261227),
      top3: pairedSeriesBootstrap(rows, target, "top3", 20261228),
      meanReciprocalRank: pairedSeriesBootstrap(rows, target, "mrr", 20261229),
      brier: pairedSeriesBootstrap(rows, target, "brier", 20261230),
    },
    byReliabilityTier,
  };
}

/**
 * Inner validation history for one outer target. Exact start times are not
 * reliable across feeds, so same-calendar-day series are excluded even when
 * they sort earlier by position.
 */
export function nestedValidationGroups<Group extends { date: string }>(
  groups: readonly Group[],
  targetIndex: number,
  innerWindowSeries: number,
): Group[] {
  const target = groups[targetIndex];
  if (!target) return [];
  return groups
    .slice(0, targetIndex)
    .filter((group) => group.date < target.date)
    .slice(-innerWindowSeries);
}

export function runNestedChronologicalBacktest(
  drafts: HistoricalDraft[],
  minimumPriorSeries = NESTED_MINIMUM_PRIOR_SERIES,
  innerWindowSeries = NESTED_INNER_WINDOW_SERIES,
): NestedBacktestResult {
  const { groups } = groupSeries(drafts);
  const outerRows: NestedOuterDecision[] = [];
  for (let index = minimumPriorSeries; index < groups.length; index += 1) {
    const targetGroup = groups[index];
    const validationGroups = nestedValidationGroups(groups, index, innerWindowSeries);
    const innerRows = nestedWalkForwardDecisions(drafts, validationGroups.map((group) => group.id));
    const selectedPickModel = selectedModelFor(innerRows, "pick");
    const selectedBanModel = selectedModelFor(innerRows, "ban");
    const selectedSimplePickModel = selectedModelFor(innerRows, "pick", SIMPLE_BASELINE_IDS);
    const selectedSimpleBanModel = selectedModelFor(innerRows, "ban", SIMPLE_BASELINE_IDS);
    const outerPredictions = nestedWalkForwardDecisions(drafts, [targetGroup.id]);
    outerRows.push(...outerPredictions.map((row) => ({
      ...row,
      selectedPickModel,
      selectedBanModel,
      selectedSimplePickModel,
      selectedSimpleBanModel,
    })));
  }

  const validationGroups = groups.slice(-innerWindowSeries);
  const deploymentRows = nestedWalkForwardDecisions(drafts, validationGroups.map((group) => group.id));
  const deploymentConfig: RecommendationModelConfig = {
    method: "nested-chronological-top3-v1",
    pickModel: selectedModelFor(deploymentRows, "pick", SIMPLE_BASELINE_IDS),
    banModel: selectedModelFor(deploymentRows, "ban", SIMPLE_BASELINE_IDS),
    selectionMetric: "top3-hit-then-mrr-then-simplest",
    selectedFromSeries: validationGroups.length,
    trainedThrough: groups.at(-1)?.date ?? "",
  };
  const dateRange = {
    from: groups[Math.min(minimumPriorSeries, groups.length)]?.date ?? "",
    to: groups.at(-1)?.date ?? "",
  };
  const byOpponent: NestedBacktestResult["byOpponent"] = {};
  const byGameIndex: NestedBacktestResult["byGameIndex"] = {};
  for (const row of outerRows) {
    const opponentRows = outerRows.filter((candidate) => candidate.opponentId === row.opponentId);
    const gameRows = outerRows.filter((candidate) => candidate.gameIndex === row.gameIndex);
    byOpponent[row.opponentId] = {
      pick: summarizeModel(nestedMetricRows(opponentRows), "pick", "nested"),
      ban: summarizeModel(nestedMetricRows(opponentRows), "ban", "nested"),
    };
    byGameIndex[String(row.gameIndex)] = {
      pick: summarizeModel(nestedMetricRows(gameRows), "pick", "nested"),
      ban: summarizeModel(nestedMetricRows(gameRows), "ban", "nested"),
    };
  }
  return {
    method: "nested-rolling-origin-series-v1",
    primaryMetric: "top3-hit-rate",
    tieBreakers: ["mean-reciprocal-rank", "predefined-simplicity-order"],
    innerWindowSeries,
    minimumPriorSeries,
    outerSeries: new Set(outerRows.map((row) => row.seriesId)).size,
    decisions: outerRows.length,
    period: dateRange,
    pick: summarizeNestedTarget(outerRows, "pick"),
    ban: summarizeNestedTarget(outerRows, "ban"),
    byOpponent,
    byGameIndex,
    deploymentModelConfig: deploymentConfig,
  };
}