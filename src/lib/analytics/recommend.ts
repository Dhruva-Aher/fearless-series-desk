import { isRecommendationEligible } from "@/lib/fearless/engine";
import { isGameLocked } from "@/lib/fearless/locks";
import type { HistoricalDraft, SeriesState } from "@/lib/types";
import {
  DEFAULT_PRIOR_STRENGTH,
  ESTIMATION_METHOD,
  estimateRate,
  type EvidenceQuality,
  type RateEstimate,
} from "./estimate";
import {
  EVIDENCE_METHOD,
  materializeRecommendationEvidence,
  type EvidenceTable,
  type OpportunityCount,
  type PreparedRecommendationEvidence,
  type RecommendationEvidence,
} from "./evidence";

export const RECOMMENDATION_METHODOLOGY_VERSION = "scout-recommendation-v1";

export type RecommendationTarget = "pick" | "ban";
export type EvidenceLevel =
  | "opponent-patch-game"
  | "opponent-game"
  | "opponent-patch"
  | "opponent-all"
  | "c9-matchup-baseline";
export type RecommendationDisposition = "likely" | "above-baseline" | "no-call";

export interface RankedCandidate {
  championId: string;
  target: RecommendationTarget;
  disposition: RecommendationDisposition;
  count: number;
  opportunities: number;
  rawCount: number;
  rawOpportunities: number;
  overallCount: number;
  overallOpportunities: number;
  observedRate: number | null;
  estimatedLikelihood: number | null;
  uncertainty: RateEstimate["interval"];
  quality: EvidenceQuality;
  baselineCount: number;
  baselineOpportunities: number;
  baselineRate: number | null;
  baselineInterval: RateEstimate["interval"];
  evidenceLevel: EvidenceLevel;
  fallbackUsed: boolean;
  opportunityDefinition: string;
  dateRange: EvidenceTable["dateRange"];
}

export type RecommendationResult =
  | {
      status: "recommendation";
      methodologyVersion: typeof RECOMMENDATION_METHODOLOGY_VERSION;
      estimationMethod: typeof ESTIMATION_METHOD;
      opponentId: string;
      patch: string;
      gameIndex: HistoricalDraft["seriesGameIndex"];
      candidate: RankedCandidate;
      alternatives: RankedCandidate[];
      limitations: string[];
    }
  | {
      status: "abstain";
      methodologyVersion: typeof RECOMMENDATION_METHODOLOGY_VERSION;
      reason:
        | "locked"
        | "opponent-mismatch"
        | "methodology-mismatch"
        | "no-eligible-candidates"
        | "insufficient-evidence";
      message: string;
    };

function countsFor(table: EvidenceTable | undefined, championId: string, target: RecommendationTarget): OpportunityCount | null {
  if (!table) return null;
  return table.byChampion[championId]?.[target === "pick" ? "picks" : "bans"] ?? null;
}

function estimateCounts(
  counts: OpportunityCount | null,
  parentMean: number | null,
  priorStrength: number,
): RateEstimate | null {
  if (!counts || counts.opportunities <= 0) return null;
  return estimateRate(counts.count, counts.opportunities, parentMean, priorStrength);
}

function combineCounts(
  tables: EvidenceTable[],
  championId: string,
  target: RecommendationTarget,
): OpportunityCount | null {
  const rows = tables
    .map((table) => countsFor(table, championId, target))
    .filter((counts): counts is OpportunityCount => counts !== null);
  if (rows.length === 0) return null;
  return rows.reduce(
    (total, counts) => ({
      count: total.count + counts.count,
      opportunities: total.opportunities + counts.opportunities,
      rawCount: total.rawCount + counts.rawCount,
      rawOpportunities: total.rawOpportunities + counts.rawOpportunities,
      preDraftOpportunities: total.preDraftOpportunities + counts.preDraftOpportunities,
      seriesCount: total.seriesCount + counts.seriesCount,
      seriesOpportunities: total.seriesOpportunities + counts.seriesOpportunities,
    }),
    { count: 0, opportunities: 0, rawCount: 0, rawOpportunities: 0, preDraftOpportunities: 0, seriesCount: 0, seriesOpportunities: 0 },
  );
}

function globalRate(table: EvidenceTable, target: RecommendationTarget): number | null {
  const counts = Object.values(table.byChampion).reduce(
    (total, evidence) => {
      const current = evidence[target === "pick" ? "picks" : "bans"];
      return {
        count: total.count + current.count,
        opportunities: total.opportunities + current.opportunities,
      };
    },
    { count: 0, opportunities: 0 },
  );
  return counts.opportunities > 0 ? counts.count / counts.opportunities : null;
}

function aggregateCandidate(
  evidence: PreparedRecommendationEvidence,
  championId: string,
  target: RecommendationTarget,
  state: SeriesState,
  priorStrength: number,
): RankedCandidate | null {
  const game = state.games.find((candidate) => candidate.gameIndex === state.activeGameIndex);
  if (!game) return null;
  const action = target === "pick" ? "expect-pick" : "expect-ban";
  if (!isRecommendationEligible(state, state.activeGameIndex, action, championId)) return null;

  const populationCounts = countsFor(evidence.population, championId, target);
  const populationEstimate = estimateCounts(
    populationCounts,
    globalRate(evidence.population, target),
    priorStrength,
  );
  const baselineRate = populationEstimate?.posteriorMean ?? null;
  const baselineInterval = populationEstimate?.interval ?? null;
  const overallCounts = countsFor(evidence.opponentAll, championId, target);
  if (!overallCounts) return null;

  const overallEstimate = estimateCounts(overallCounts, baselineRate, priorStrength);
  const patchCounts = countsFor(evidence.byPatch[state.patch], championId, target);
  const otherPatches = Object.entries(evidence.byPatch)
    .filter(([patch]) => patch !== state.patch)
    .map(([, table]) => table);
  const otherPatchEstimate = estimateCounts(
    combineCounts(otherPatches, championId, target),
    baselineRate,
    priorStrength,
  );
  const patchEstimate = estimateCounts(
    patchCounts,
    otherPatchEstimate?.posteriorMean ?? baselineRate,
    priorStrength,
  );
  const gameCounts = countsFor(evidence.byGameIndex[state.activeGameIndex], championId, target);
  const otherGames = Object.entries(evidence.byGameIndex)
    .filter(([gameIndex]) => Number(gameIndex) !== state.activeGameIndex)
    .map(([, table]) => table);
  const otherGameEstimate = estimateCounts(
    combineCounts(otherGames, championId, target),
    baselineRate,
    priorStrength,
  );
  const gameEstimate = estimateCounts(
    gameCounts,
    otherGameEstimate?.posteriorMean ?? baselineRate,
    priorStrength,
  );
  const patchGameTable = evidence.byPatchAndGame[state.patch]?.[state.activeGameIndex];
  const patchGameCounts = countsFor(patchGameTable, championId, target);
  const otherPatchGameCells = Object.entries(evidence.byPatchAndGame).flatMap(([patch, games]) =>
    Object.entries(games)
      .filter(([gameIndex]) => patch !== state.patch || Number(gameIndex) !== state.activeGameIndex)
      .flatMap(([, table]) => table ? [table] : []),
  );
  const otherPatchGameEstimate = estimateCounts(
    combineCounts(otherPatchGameCells, championId, target),
    baselineRate,
    priorStrength,
  );
  const patchGameEstimate = estimateCounts(
    patchGameCounts,
    otherPatchGameEstimate?.posteriorMean ?? baselineRate,
    priorStrength,
  );

  let selectedCounts = overallEstimate ? overallCounts : populationCounts;
  let selectedEstimate = overallEstimate ?? populationEstimate;
  let selectedTable = overallEstimate ? evidence.opponentAll : evidence.population;
  let evidenceLevel: EvidenceLevel = overallEstimate ? "opponent-all" : "c9-matchup-baseline";
  if (patchEstimate && patchCounts) {
    selectedCounts = patchCounts;
    selectedEstimate = patchEstimate;
    selectedTable = evidence.byPatch[state.patch];
    evidenceLevel = "opponent-patch";
  }
  if (gameEstimate && gameCounts) {
    selectedCounts = gameCounts;
    selectedEstimate = gameEstimate;
    selectedTable = evidence.byGameIndex[state.activeGameIndex] ?? evidence.opponentAll;
    evidenceLevel = "opponent-game";
  }
  if (patchGameEstimate && patchGameCounts) {
    selectedCounts = patchGameCounts;
    selectedEstimate = patchGameEstimate;
    selectedTable = patchGameTable ?? evidence.opponentAll;
    evidenceLevel = "opponent-patch-game";
  }

  if (!selectedEstimate?.interval || selectedEstimate.posteriorMean === null) return null;
  const lower = selectedEstimate.interval.lower;
  const baselineUpper = baselineInterval?.upper ?? null;
  const disposition: RecommendationDisposition = overallCounts.count === 0
    ? "no-call"
    : selectedEstimate.posteriorMean >= 0.5
      ? "likely"
      : baselineUpper !== null && lower > baselineUpper
        ? "above-baseline"
        : "no-call";

  if (!selectedCounts) return null;

  return {
    championId,
    target,
    disposition,
    count: selectedCounts.count,
    opportunities: selectedCounts.opportunities,
    rawCount: selectedCounts.rawCount,
    rawOpportunities: selectedCounts.rawOpportunities,
    overallCount: overallCounts.count,
    overallOpportunities: overallCounts.opportunities,
    observedRate: selectedEstimate.observedRate,
    estimatedLikelihood: selectedEstimate.posteriorMean,
    uncertainty: selectedEstimate.interval,
    quality: selectedEstimate.quality,
    baselineCount: populationCounts?.count ?? 0,
    baselineOpportunities: populationCounts?.opportunities ?? 0,
    baselineRate,
    baselineInterval,
    evidenceLevel,
    fallbackUsed: evidenceLevel !== "opponent-patch-game",
    opportunityDefinition:
      target === "pick"
        ? "Unspent entering the game and not banned by either side in the first three bans; pick order within the game is unavailable."
        : "Unspent entering the game; exact cross-team ban-turn order is unavailable in the normalized history.",
    dateRange: selectedTable.dateRange,
  };
}

export function rankCandidates(
  evidence: RecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
  priorStrength = DEFAULT_PRIOR_STRENGTH,
): RankedCandidate[] {
  if (!Number.isFinite(priorStrength) || priorStrength < 0) {
    throw new RangeError("priorStrength must be non-negative and finite");
  }
  const preparedEvidence = materializeRecommendationEvidence(evidence);
  const championIds = Object.keys(preparedEvidence.opponentAll.byChampion);
  return championIds
    .map((championId) => aggregateCandidate(preparedEvidence, championId, target, state, priorStrength))
    .filter((candidate): candidate is RankedCandidate => candidate !== null)
    .sort(
      (a, b) => {
        const dispositionOrder = { likely: 2, "above-baseline": 1, "no-call": 0 };
        const aLift = a.uncertainty && a.baselineInterval
          ? a.uncertainty.lower - a.baselineInterval.upper
          : -1;
        const bLift = b.uncertainty && b.baselineInterval
          ? b.uncertainty.lower - b.baselineInterval.upper
          : -1;
        const evidenceSeparation = a.disposition === "above-baseline" && b.disposition === "above-baseline"
          ? bLift - aLift
          : (b.uncertainty?.lower ?? -1) - (a.uncertainty?.lower ?? -1);
        return (
          dispositionOrder[b.disposition] - dispositionOrder[a.disposition] ||
          evidenceSeparation ||
          (b.estimatedLikelihood ?? -1) - (a.estimatedLikelihood ?? -1) ||
          b.count - a.count ||
          b.opportunities - a.opportunities ||
          a.championId.localeCompare(b.championId)
        );
      },
    );
}

export function recommend(
  evidence: RecommendationEvidence,
  state: SeriesState,
  target: RecommendationTarget,
  priorStrength = DEFAULT_PRIOR_STRENGTH,
): RecommendationResult {
  if (isGameLocked(state, state.activeGameIndex)) {
    return {
      status: "abstain",
      methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
      reason: "locked",
      message: `Game ${state.activeGameIndex} is locked; no actionable recommendation is available.`,
    };
  }
  if (evidence.opponentId !== state.opponentId) {
    return {
      status: "abstain",
      methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
      reason: "opponent-mismatch",
      message: "Scouting evidence does not match the selected opponent; no recommendation is shown.",
    };
  }
  if (evidence.method !== EVIDENCE_METHOD) {
    return {
      status: "abstain",
      methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
      reason: "methodology-mismatch",
      message: "The scouting evidence uses an unsupported methodology version; no recommendation is shown.",
    };
  }

  const ranked = rankCandidates(evidence, state, target, priorStrength);
  if (ranked.length === 0) {
    return {
      status: "abstain",
      methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
      reason: "no-eligible-candidates",
      message: "No historically observed champion is currently legal for this action.",
    };
  }
  const candidate = ranked.find((entry) => entry.disposition !== "no-call");
  if (!candidate) {
    return {
      status: "abstain",
      methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
      reason: "insufficient-evidence",
      message: "No remaining champion has a sufficiently distinct opponent-specific pattern.",
    };
  }

  const alternatives = ranked
    .filter((entry) => entry.championId !== candidate.championId && entry.disposition !== "no-call")
    .slice(0, 2);
  return {
    status: "recommendation",
    methodologyVersion: RECOMMENDATION_METHODOLOGY_VERSION,
    estimationMethod: ESTIMATION_METHOD,
    opponentId: evidence.opponentId,
    patch: state.patch,
    gameIndex: state.activeGameIndex,
    candidate,
    alternatives,
    limitations: [
      "The smoothed likelihood is an empirical-Bayes estimate, not a calibrated forecast.",
      "The 95% Wilson interval describes observed opportunity-rate uncertainty, not the probability that a recommendation is correct.",
      "Population comparisons are limited to other Cloud9 matchups in the available GRID sample.",
      "Draft records do not preserve full pick-phase order, so pick opportunities are defined at the first pick phase.",
    ],
  };
}