import { PICKS_PER_TEAM, isRecommendationEligible } from "@/lib/fearless/engine";
import { isGameLocked } from "@/lib/fearless/locks";
import type { SeriesState } from "@/lib/types";
import { estimateRate, type EvidenceQuality } from "./estimate";
import {
  EVIDENCE_METHOD,
  materializeRecommendationEvidence,
  type EvidenceTable,
  type PreparedRecommendationEvidence,
  type RecommendationEvidence,
} from "./evidence";
import { rankCandidates, type EvidenceLevel, type RankedCandidate, type RecommendationTarget } from "./recommend";

export const MODEL_PRIOR_STRENGTH = 20;
export const CONTEXTUAL_PRIOR_STRENGTH = 10;
const preparedEvidenceCache = new WeakMap<RecommendationEvidence, PreparedRecommendationEvidence>();

export const RECOMMENDATION_MODEL_IDS = [
  "hierarchical-v1",
  "hierarchical-posterior-mean",
  "hierarchical-no-disposition",
  "hierarchical-no-interval",
  "opponent-raw",
  "opponent-pre-draft",
  "opponent-smoothed",
  "recent-opponent",
  "time-decayed",
  "game-shrunk",
  "patch-shrunk",
  "contextual-blend",
  "equal-weight-baseline",
] as const;

export type RecommendationModelId = (typeof RECOMMENDATION_MODEL_IDS)[number];
export type PatchFilter = string | "all";

export const SIMPLE_BASELINE_IDS: readonly RecommendationModelId[] = [
  "opponent-raw",
  "opponent-pre-draft",
  "opponent-smoothed",
  "recent-opponent",
  "time-decayed",
  "equal-weight-baseline",
];

const MODEL_NAMES: Record<RecommendationModelId, string> = {
  "hierarchical-v1": "Published hierarchical ranking",
  "hierarchical-posterior-mean": "Hierarchical posterior mean",
  "hierarchical-no-disposition": "Hierarchical without disposition ordering",
  "hierarchical-no-interval": "Hierarchical without interval ordering",
  "opponent-raw": "Opponent raw frequency",
  "opponent-pre-draft": "Opponent frequency, not Fearless-spent entering",
  "opponent-smoothed": "Opponent frequency smoothed to C9 population",
  "recent-opponent": "Recent opponent frequency · last 10 series",
  "time-decayed": "Opponent frequency · 10-series half-life",
  "game-shrunk": "Game-index frequency shrunk to other games",
  "patch-shrunk": "Patch frequency shrunk to other patches",
  "contextual-blend": "Equal blend of opponent, game and patch estimates",
  "equal-weight-baseline": "Equal blend of opponent, recent and population rates",
};

export function recommendationModelName(modelId: RecommendationModelId): string {
  return MODEL_NAMES[modelId];
}

export interface RankedModelCandidate {
  championId: string;
  target: RecommendationTarget;
  score: number;
  probabilityComparable: boolean;
  scoreDefinition: string;
  count: number;
  opportunities: number;
  rawCount: number;
  rawOpportunities: number;
  preDraftOpportunities: number;
  seriesCount: number;
  seriesOpportunities: number;
  totalSeries: number;
  quality: EvidenceQuality;
  uncertainty: { lower: number; upper: number; halfWidth: number } | null;
  evidenceScope: string;
}

export type WatchlistCandidate = {
  championId: string;
  count: number;
  opportunities: number;
  rawCount: number;
  rawOpportunities: number;
  seriesCount: number;
  seriesOpportunities: number;
  populationCount: number;
  populationOpportunities: number;
  opponentSeriesCount: number;
  opponentSeriesOpportunities: number;
  populationSeriesCount: number;
  populationSeriesOpportunities: number;
  opponentLower: number;
  populationUpper: number;
};

export interface ModelRanking {
  status: "ranked" | "abstain";
  reason?: "locked" | "opponent-mismatch" | "methodology-mismatch" | "invalid-model" | "no-eligible-candidates" | "no-observed-events";
  message?: string;
  modelId: RecommendationModelId;
  modelName: string;
  target: RecommendationTarget;
  ranked: RankedModelCandidate[];
  shortlist: RankedModelCandidate[];
  watchlist: WatchlistCandidate[];
  opponentSeriesCount: number;
  patchFilter: PatchFilter;
  /** Which history the model actually used; it can be broader than the patch filter. */
  scope: ModelEvidenceScope | null;
}

export interface ModelEvidenceScope {
  modelUsesPatch: boolean;
  modelHistory: "opponent-all" | "opponent-recent" | "opponent-patch-context";
  modelDrafts: number;
  modelSeries: number;
  selectedPatchDrafts: number | null;
  selectedPatchSeries: number | null;
  label: string;
}

const PATCH_AWARE_MODELS: ReadonlySet<RecommendationModelId> = new Set<RecommendationModelId>([
  "patch-shrunk",
  "contextual-blend",
  "hierarchical-v1",
  "hierarchical-posterior-mean",
  "hierarchical-no-disposition",
  "hierarchical-no-interval",
]);

export function modelEvidenceScope(
  evidence: PreparedRecommendationEvidence,
  modelId: RecommendationModelId,
  patchFilter: PatchFilter,
): ModelEvidenceScope {
  const selected = patchFilter === "all" ? null : evidence.byPatch[patchFilter];
  const selectedPatchDrafts = patchFilter === "all" ? null : selected?.draftCount ?? 0;
  const selectedPatchSeries = patchFilter === "all" ? null : selected?.seriesCount ?? 0;
  const modelUsesPatch = patchFilter !== "all" && PATCH_AWARE_MODELS.has(modelId);
  const history = modelId === "recent-opponent" ? evidence.recent : evidence.opponentAll;
  const modelHistory = modelUsesPatch
    ? "opponent-patch-context"
    : modelId === "recent-opponent"
      ? "opponent-recent"
      : "opponent-all";
  const historyLabel = modelHistory === "opponent-recent" ? "recent opponent history" : "all opponent history";
  const label = patchFilter === "all"
    ? `Model evidence: ${historyLabel} (${history.draftCount} games, ${history.seriesCount} series).`
    : modelUsesPatch
      ? `Model evidence: patch ${patchFilter} (${selectedPatchDrafts} games) shrunk toward ${historyLabel} (${history.draftCount} games).`
      : `Filter: patch ${patchFilter} (${selectedPatchDrafts} games). This model ignores patch and uses ${historyLabel} (${history.draftCount} games, ${history.seriesCount} series).`;
  return {
    modelUsesPatch,
    modelHistory,
    modelDrafts: history.draftCount,
    modelSeries: history.seriesCount,
    selectedPatchDrafts,
    selectedPatchSeries,
    label,
  };
}

export interface ModelRankingOptions {
  patchFilter?: PatchFilter;
  priorStrength?: number;
}

function prepareOnce(evidence: RecommendationEvidence): PreparedRecommendationEvidence {
  const cached = preparedEvidenceCache.get(evidence);
  if (cached) return cached;
  const prepared = materializeRecommendationEvidence(evidence);
  preparedEvidenceCache.set(evidence, prepared);
  return prepared;
}

interface ScoreDetails {
  score: number | null;
  definition: string;
  table?: EvidenceTable;
  counts?: { count: number; opportunities: number };
  scope: string;
}

function eventCounts(table: EvidenceTable | undefined, championId: string, target: RecommendationTarget) {
  const evidence = table?.byChampion[championId];
  return evidence?.[target === "pick" ? "picks" : "bans"];
}

function rawRate(table: EvidenceTable | undefined, championId: string, target: RecommendationTarget): ScoreDetails {
  const counts = eventCounts(table, championId, target);
  if (!counts || counts.rawOpportunities === 0) {
    return { score: null, definition: "raw game-level set frequency", table, scope: "No observations" };
  }
  return {
    score: counts.rawCount / counts.rawOpportunities,
    definition: "raw game-level set frequency (unconditional)",
    table,
    counts: { count: counts.rawCount, opportunities: counts.rawOpportunities },
    scope: "Opponent all-game history",
  };
}

function preDraftRate(
  table: EvidenceTable | undefined,
  championId: string,
  target: RecommendationTarget,
): ScoreDetails {
  const counts = eventCounts(table, championId, target);
  if (!counts || counts.preDraftOpportunities === 0) {
    return { score: null, definition: "frequency conditional on not being Fearless-spent entering", table, scope: "No pre-draft opportunities" };
  }
  return {
    score: counts.count / counts.preDraftOpportunities,
    definition: "frequency conditional on not being Fearless-spent entering (not a pre-ban prediction)",
    table,
    counts: { count: counts.count, opportunities: counts.preDraftOpportunities },
    scope: "Opponent all-game history",
  };
}

function shrinkRate(
  table: EvidenceTable | undefined,
  championId: string,
  target: RecommendationTarget,
  parentRate: number | null,
  strength = CONTEXTUAL_PRIOR_STRENGTH,
  fallbackTable?: EvidenceTable,
): ScoreDetails {
  const counts = eventCounts(table, championId, target);
  if (!counts || counts.rawOpportunities === 0) {
    return { score: parentRate, definition: "broader-scope rate (no child observations)", table: fallbackTable ?? table, scope: "Broader-scope fallback" };
  }
  const estimate = estimateRate(counts.rawCount, counts.rawOpportunities, parentRate, strength);
  return {
    score: estimate.posteriorMean,
    definition: `raw game-level frequency shrunk toward its parent with ${strength} pseudo-games`,
    table,
    counts: { count: counts.rawCount, opportunities: counts.rawOpportunities },
    scope: "Partially pooled historical context",
  };
}

function aggregateRate(
  tables: EvidenceTable[],
  championId: string,
  target: RecommendationTarget,
): number | null {
  let count = 0;
  let opportunities = 0;
  for (const table of tables) {
    const counts = eventCounts(table, championId, target);
    if (counts) {
      count += counts.rawCount;
      opportunities += counts.rawOpportunities;
    }
  }
  return opportunities > 0 ? count / opportunities : null;
}

function decayedRate(
  evidence: PreparedRecommendationEvidence,
  championId: string,
  target: RecommendationTarget,
): ScoreDetails {
  const champion = evidence.decayed.byChampion[championId];
  const count = target === "pick" ? champion?.picks : champion?.bans;
  const denominator = evidence.decayed.effectiveDraftWeight;
  if (count === undefined || denominator <= 0) {
    return { score: null, definition: "exponentially weighted rate; 10-series half-life", scope: "No dated weighted observations" };
  }
  return {
    score: count / denominator,
    definition: `exponentially weighted game-level set frequency (half-life ${evidence.decayed.halfLifeSeries} series)`,
    table: evidence.opponentAll,
    counts: { count: eventCounts(evidence.opponentAll, championId, target)?.rawCount ?? 0, opportunities: eventCounts(evidence.opponentAll, championId, target)?.rawOpportunities ?? 0 },
    scope: `All dated opponent history; effective weighted sample ${denominator.toFixed(1)} games`,
  };
}

function scopeRate(
  evidence: PreparedRecommendationEvidence,
  championId: string,
  target: RecommendationTarget,
  gameIndex: SeriesState["activeGameIndex"],
  patchFilter: PatchFilter,
  modelId: RecommendationModelId,
): ScoreDetails {
  const opponent = rawRate(evidence.opponentAll, championId, target);
  const population = rawRate(evidence.population, championId, target);
  const populationRate = population.score;
  const opponentRate = opponent.score;
  const patchTable = patchFilter === "all" ? undefined : evidence.byPatch[patchFilter];
  const gameTable = evidence.byGameIndex[gameIndex];
  const otherGameTables = Object.entries(evidence.byGameIndex)
    .filter(([index]) => Number(index) !== gameIndex)
    .map(([, table]) => table)
    .filter((table): table is EvidenceTable => table !== undefined);
  const gameParent = aggregateRate(otherGameTables, championId, target) ?? populationRate;

  switch (modelId) {
    case "opponent-raw":
      return opponent;
    case "opponent-pre-draft":
      return preDraftRate(evidence.opponentAll, championId, target);
    case "opponent-smoothed":
      return shrinkRate(evidence.opponentAll, championId, target, populationRate);
    case "recent-opponent":
      return { ...rawRate(evidence.recent, championId, target), definition: "raw game-level set frequency in the latest dated 10 opponent series", scope: `Recent ${evidence.recent.draftCount} games` };
    case "time-decayed":
      return decayedRate(evidence, championId, target);
    case "game-shrunk": {
      return shrinkRate(gameTable, championId, target, gameParent, undefined, evidence.opponentAll);
    }
    case "patch-shrunk": {
      if (!patchTable) return { ...opponent, definition: "opponent-wide fallback (All patches selected)", scope: "Opponent all-game history" };
      const others = Object.entries(evidence.byPatch)
        .filter(([patch]) => patch !== patchFilter)
        .map(([, table]) => table);
      const parent = aggregateRate(others, championId, target) ?? populationRate;
      return shrinkRate(patchTable, championId, target, parent, undefined, evidence.opponentAll);
    }
    case "contextual-blend": {
      const components = [opponentRate];
      const gameResult = shrinkRate(gameTable, championId, target, gameParent, undefined, evidence.opponentAll);
      const game = gameResult.score;
      if (game !== null) components.push(game);
      if (patchTable) {
        const siblings = Object.entries(evidence.byPatch)
          .filter(([patch]) => patch !== patchFilter)
          .map(([, table]) => table);
        const patchParent = aggregateRate(siblings, championId, target) ?? populationRate;
        const patch = shrinkRate(patchTable, championId, target, patchParent, undefined, evidence.opponentAll).score;
        if (patch !== null) components.push(patch);
      }
      if (populationRate !== null) components.push(populationRate);
      const available = components.filter((score): score is number => score !== null);
      const supportTable = gameTable ?? patchTable ?? evidence.opponentAll;
      const supportCounts = eventCounts(supportTable, championId, target);
      return {
        ...opponent,
        score: available.length ? available.reduce((sum, score) => sum + score, 0) / available.length : null,
        table: supportTable,
        counts: supportCounts ? { count: supportCounts.rawCount, opportunities: supportCounts.rawOpportunities } : undefined,
        definition: "fixed equal-weight blend of opponent-wide, game-shrunk, and (when selected) patch-shrunk rates",
        scope: patchFilter === "all" ? `Game ${gameIndex}; all patches` : `Game ${gameIndex} · Patch ${patchFilter}`,
      };
    }
    case "equal-weight-baseline": {
      const recent = rawRate(evidence.recent, championId, target).score;
      const preDraft = preDraftRate(evidence.opponentAll, championId, target).score;
      const available = [preDraft, recent, populationRate].filter((score): score is number => score !== null);
      return {
        ...opponent,
        score: available.length ? available.reduce((sum, score) => sum + score, 0) / available.length : null,
        definition: "fixed equal-weight blend of pre-draft-available opponent, recent, and leave-opponent-out population rates",
        scope: "Opponent, recent and population histories",
      };
    }
    default:
      return { ...opponent, scope: "Hierarchical estimator" };
  }
}

function modelCandidateFromLegacy(
  candidate: RankedCandidate,
  modelId: RecommendationModelId,
  evidence: PreparedRecommendationEvidence,
  state: SeriesState,
): RankedModelCandidate {
  const supportTable = legacySupportTable(candidate.evidenceLevel, evidence, state);
  const support = eventCounts(supportTable, candidate.championId, candidate.target);
  const seriesEstimate = support?.seriesOpportunities
    ? estimateRate(support.seriesCount, support.seriesOpportunities)
    : null;
  return {
    championId: candidate.championId,
    target: candidate.target,
    score: candidate.estimatedLikelihood ?? 0,
    probabilityComparable: false,
    scoreDefinition: `hierarchical estimate · ${modelId}`,
    count: candidate.count,
    opportunities: candidate.opportunities,
    rawCount: candidate.rawCount,
    rawOpportunities: candidate.rawOpportunities,
    preDraftOpportunities: candidate.opportunities,
    seriesCount: support?.seriesCount ?? 0,
    seriesOpportunities: support?.seriesOpportunities ?? 0,
    totalSeries: evidence.opponentSeriesCount,
    quality: seriesEstimate?.quality ?? candidate.quality,
    uncertainty: seriesEstimate?.interval ?? candidate.uncertainty,
    evidenceScope: candidate.evidenceLevel,
  };
}

function legacySupportTable(
  evidenceLevel: EvidenceLevel,
  evidence: PreparedRecommendationEvidence,
  state: SeriesState,
): EvidenceTable {
  switch (evidenceLevel) {
    case "opponent-patch-game":
      return evidence.byPatchAndGame[state.patch]?.[state.activeGameIndex]
        ?? evidence.byGameIndex[state.activeGameIndex]
        ?? evidence.opponentAll;
    case "opponent-game":
      return evidence.byGameIndex[state.activeGameIndex] ?? evidence.opponentAll;
    case "opponent-patch":
      return evidence.byPatch[state.patch] ?? evidence.opponentAll;
    case "opponent-all":
      return evidence.opponentAll;
    case "c9-matchup-baseline":
      return evidence.population;
  }
}

function rankLegacyVariant(
  evidence: RecommendationEvidence,
  prepared: PreparedRecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
  modelId: RecommendationModelId,
  patchFilter: PatchFilter,
  priorStrength: number,
): RankedModelCandidate[] {
  const rankingState = { ...state, patch: patchFilter === "all" ? "__all__" : patchFilter };
  const candidates = rankCandidates(evidence, rankingState, target, priorStrength);
  const dispositionOrder = { likely: 2, "above-baseline": 1, "no-call": 0 };
  const sortByMean = (a: RankedCandidate, b: RankedCandidate) =>
    (b.estimatedLikelihood ?? -1) - (a.estimatedLikelihood ?? -1) ||
    b.count - a.count ||
    a.championId.localeCompare(b.championId);
  const sortByDispositionMean = (a: RankedCandidate, b: RankedCandidate) =>
    dispositionOrder[b.disposition] - dispositionOrder[a.disposition] || sortByMean(a, b);
  const sortWithoutDisposition = (a: RankedCandidate, b: RankedCandidate) => {
    const aLift = a.uncertainty && a.baselineInterval ? a.uncertainty.lower - a.baselineInterval.upper : -1;
    const bLift = b.uncertainty && b.baselineInterval ? b.uncertainty.lower - b.baselineInterval.upper : -1;
    return bLift - aLift || sortByMean(a, b);
  };
  const sorted = modelId === "hierarchical-v1"
    ? candidates
    : modelId === "hierarchical-posterior-mean"
      ? [...candidates].sort(sortByMean)
      : modelId === "hierarchical-no-disposition"
        ? [...candidates].sort(sortWithoutDisposition)
        : [...candidates].sort(sortByDispositionMean);
  return sorted.map((candidate) => modelCandidateFromLegacy(candidate, modelId, prepared, rankingState));
}

function buildWatchlist(
  evidence: PreparedRecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
): WatchlistCandidate[] {
  const rows: WatchlistCandidate[] = [];
  for (const championId of Object.keys(evidence.opponentAll.byChampion)) {
    if (!isRecommendationEligible(state, state.activeGameIndex, target === "pick" ? "expect-pick" : "expect-ban", championId)) continue;
    const opponent = eventCounts(evidence.opponentAll, championId, target);
    const population = eventCounts(evidence.population, championId, target);
    if (!opponent || !population || opponent.seriesCount < 3 || opponent.seriesOpportunities === 0 || population.seriesOpportunities === 0) continue;
    const opponentInterval = estimateRate(opponent.seriesCount, opponent.seriesOpportunities).interval;
    const populationInterval = estimateRate(population.seriesCount, population.seriesOpportunities).interval;
    if (!opponentInterval || !populationInterval || opponentInterval.lower <= populationInterval.upper) continue;
    rows.push({
      championId,
      count: opponent.count,
      opportunities: opponent.opportunities,
      rawCount: opponent.rawCount,
      rawOpportunities: opponent.rawOpportunities,
      seriesCount: opponent.seriesCount,
      seriesOpportunities: opponent.seriesOpportunities,
      populationCount: population.rawCount,
      populationOpportunities: population.rawOpportunities,
      opponentSeriesCount: opponent.seriesCount,
      opponentSeriesOpportunities: opponent.seriesOpportunities,
      populationSeriesCount: population.seriesCount,
      populationSeriesOpportunities: population.seriesOpportunities,
      opponentLower: opponentInterval.lower,
      populationUpper: populationInterval.upper,
    });
  }
  return rows.sort((a, b) =>
    (b.opponentLower - b.populationUpper) - (a.opponentLower - a.populationUpper) ||
    b.rawCount - a.rawCount ||
    a.championId.localeCompare(b.championId),
  );
}

export function rankByModel(
  recommendationEvidence: RecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
  modelId: RecommendationModelId,
  options: ModelRankingOptions = {},
): ModelRanking {
  const patchFilter = options.patchFilter ?? state.patch;
  const base: ModelRanking = {
    status: "abstain",
    modelId,
    modelName: recommendationModelName(modelId),
    target,
    ranked: [],
    shortlist: [],
    watchlist: [],
    opponentSeriesCount: 0,
    patchFilter,
    scope: null,
  };
  if (isGameLocked(state, state.activeGameIndex)) {
    return { ...base, reason: "locked", message: `Game ${state.activeGameIndex} is locked; no actionable shortlist is available.` };
  }
  if (recommendationEvidence.opponentId !== state.opponentId) {
    return { ...base, reason: "opponent-mismatch", message: "Scouting evidence does not match the selected opponent." };
  }
  if (recommendationEvidence.method !== EVIDENCE_METHOD) {
    return { ...base, reason: "methodology-mismatch", message: "Scouting evidence must be regenerated for the current evidence schema." };
  }

  const evidence = prepareOnce(recommendationEvidence);
  base.scope = modelEvidenceScope(evidence, modelId, patchFilter);
  const legalIds = Object.keys(evidence.opponentAll.byChampion).filter((championId) =>
    isRecommendationEligible(state, state.activeGameIndex, target === "pick" ? "expect-pick" : "expect-ban", championId),
  );
  if (!legalIds.length) {
    const activeGame = state.games.find((game) => game.gameIndex === state.activeGameIndex);
    const picksComplete = target === "pick" && (activeGame?.opponentPicks.length ?? 0) >= PICKS_PER_TEAM;
    return {
      ...base,
      reason: "no-eligible-candidates",
      message: picksComplete
        ? `All ${PICKS_PER_TEAM} opponent picks for Game ${state.activeGameIndex} are already planned; remove one to see a shortlist.`
        : "No historically observed champion is currently legal.",
    };
  }

  let ranked: RankedModelCandidate[];
  if (modelId.startsWith("hierarchical-")) {
    ranked = rankLegacyVariant(recommendationEvidence, evidence, state, target, modelId, patchFilter, options.priorStrength ?? MODEL_PRIOR_STRENGTH)
      .filter((candidate) => legalIds.includes(candidate.championId));
  } else {
    ranked = legalIds.map((championId) => {
      const details = scopeRate(evidence, championId, target, state.activeGameIndex, patchFilter, modelId);
      const overall = eventCounts(evidence.opponentAll, championId, target);
      const support = eventCounts(details.table ?? evidence.opponentAll, championId, target);
      const observedCount = details.counts?.count ?? overall?.rawCount ?? 0;
      const observedOpportunities = details.counts?.opportunities ?? overall?.rawOpportunities ?? 0;
      const qualityEstimate = support && support.seriesOpportunities > 0
        ? estimateRate(support.seriesCount, support.seriesOpportunities)
        : null;
      return {
        championId,
        target,
        score: details.score ?? 0,
        probabilityComparable: !["opponent-pre-draft", "equal-weight-baseline"].includes(modelId),
        scoreDefinition: details.definition,
        count: observedCount,
        opportunities: observedOpportunities,
        rawCount: overall?.rawCount ?? 0,
        rawOpportunities: overall?.rawOpportunities ?? 0,
        preDraftOpportunities: overall?.preDraftOpportunities ?? 0,
        seriesCount: support?.seriesCount ?? 0,
        seriesOpportunities: support?.seriesOpportunities ?? 0,
        totalSeries: evidence.opponentSeriesCount,
        quality: qualityEstimate?.quality ?? "insufficient",
        uncertainty: qualityEstimate?.interval ?? null,
        evidenceScope: details.scope,
      };
    }).sort((a, b) => b.score - a.score || b.rawCount - a.rawCount || a.championId.localeCompare(b.championId));
  }

  // Each model keeps its own ordering; unscored legal champions are appended
  // alphabetically so the published hierarchical order is not overwritten.
  const seen = new Set(ranked.map((candidate) => candidate.championId));
  for (const championId of [...legalIds].sort()) {
    if (!seen.has(championId)) {
      const counts = eventCounts(evidence.opponentAll, championId, target);
      ranked.push({
        championId,
        target,
        score: 0,
        probabilityComparable: false,
        scoreDefinition: "no historical event observed",
        count: 0,
        opportunities: 0,
        rawCount: counts?.rawCount ?? 0,
        rawOpportunities: counts?.rawOpportunities ?? 0,
        preDraftOpportunities: counts?.preDraftOpportunities ?? 0,
        seriesCount: counts?.seriesCount ?? 0,
        seriesOpportunities: counts?.seriesOpportunities ?? 0,
        totalSeries: evidence.opponentSeriesCount,
        quality: "insufficient",
        uncertainty: null,
        evidenceScope: "No model score available",
      });
    }
  }
  const shortlist = ranked.filter((candidate) => candidate.rawCount > 0).slice(0, 3);
  if (!shortlist.length) {
    return { ...base, reason: "no-observed-events", message: "No remaining candidate has an observed event in the opponent history." };
  }
  return {
    ...base,
    status: "ranked",
    ranked,
    shortlist,
    watchlist: buildWatchlist(evidence, state, target),
    opponentSeriesCount: evidence.opponentSeriesCount,
  };
}

export interface RecommendationModelConfig {
  method: string;
  pickModel: string;
  banModel: string;
  selectionMetric: string;
  selectedFromSeries: number;
  trainedThrough: string;
}

export function isRecommendationModelId(value: string): value is RecommendationModelId {
  return (RECOMMENDATION_MODEL_IDS as readonly string[]).includes(value);
}

export function recommendWithModel(
  evidence: RecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
  config: RecommendationModelConfig,
  patchFilter: PatchFilter = state.patch,
): ModelRanking {
  const configuredModelId = target === "pick" ? config.pickModel : config.banModel;
  if (
    config.method !== "nested-chronological-top3-v1" ||
    config.selectionMetric !== "top3-hit-then-mrr-then-simplest" ||
    !isRecommendationModelId(configuredModelId)
  ) {
    const fallback = rankByModel(evidence, state, target, "opponent-raw", { patchFilter });
    return {
      ...fallback,
      status: "abstain",
      reason: "invalid-model",
      ranked: [],
      shortlist: [],
      watchlist: [],
      message: "The stored recommendation model configuration is invalid; refresh the aggregate snapshot.",
    };
  }
  const modelId = configuredModelId;
  return rankByModel(evidence, state, target, modelId, { patchFilter });
}