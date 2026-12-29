import { isValidCalendarDate } from "@/lib/analytics/league-ban-eval";
import { assignRoles } from "@/lib/draft/composition";
import { createEmptySeries } from "@/lib/fearless/engine";
import type { GridPlayerGameRecord } from "@/lib/grid/players";
import { analyzeRoleFeasibility, COMPETITIVE_ROLES, rolePoolsCoverAllRoles, type RolePools } from "@/lib/scenario/feasibility";
import {
  evaluatePlanFeasibility,
  previewRepair,
  stressTestPlan,
  type Disruption,
} from "@/lib/strategy/stress";
import type { CompetitiveRole, HistoricalDraft } from "@/lib/types";

export interface PreSeriesPoolBuild {
  pools: RolePools | null;
  rawPools: RolePools;
  countsByChampionRole: Map<string, number>;
  countsByChampion: Map<string, number>;
  gamesObserved: number;
  seriesObserved: number;
  boxScoreRoleRows: number;
  championInferredRoleRows: number;
  unknownRoleRows: number;
  missingRoles: CompetitiveRole[];
}

export interface AbstentionBreakdown {
  invalidOrMissingDate: number;
  incompletePriorC9Pool: number;
  incompletePriorOpponentPool: number;
  cannotBuildPreSeriesPlan: number;
  /** Excluded because locked earlier games or spent champions already fail under observed pools. */
  initialPlanInfeasible: number;
  initialPlanSpentCollision: number;
  initialPlanLockedPoolMissing: number;
}

export interface BaselineSummary {
  decisionsEvaluated: number;
  flaggedVulnerable: number;
  observedBreaks: number;
  truePositives: number;
  falsePositives: number;
  survivedObservedAfterAction: number;
}

export interface HindsightReferenceSummary {
  decisionsEvaluated: number;
  survivedWithHindsight: number;
}

export interface RepairRankingStrategySummary {
  repairsSelected: number;
  survivedFullObserved: number;
  totalRemainingBreaks: number;
  averageRemainingBreaks: number | null;
}

export type RepairRankingStrategyKey =
  | "minimumEdits"
  | "maximumRemainingFlexibility"
  | "maximumValidDisruptionSurvival"
  | "minimumBreakingScenarioCount"
  | "minimumWorstCaseUncoveredRoles"
  | "opponentWeightedResilience";

export interface CaseStudyCandidate {
  seriesId: string;
  opponentId: string;
  gameIndex: 3 | 4 | 5;
  year: string;
  priorC9Series: number;
  priorOpponentSeries: number;
  plannedPicksCount: number;
  observedBansCount: number;
  observedPicksCount: number;
  observedInterventionCount: number;
  validDisruptionsTested: number;
  opponentInfeasibleExcluded: number;
  breakingDisruptionsFound: number;
  flaggedBeforeObserved: boolean;
  observedInterventionBrokePlan: boolean;
  breakingActionKinds: Array<{ kind: "ban" | "pick"; role: CompetitiveRole | "unknown" }>;
  repairFound: boolean;
  repairChangedSelections: number | null;
  repairSurvivedSameObserved: boolean;
  repairRemainingBreaks: number | null;
}

export interface ProtocolSummary {
  protocol: "pre-series-planning" | "between-game-coaching";
  eligibleSeries: number;
  eligibleDecisions: number;
  /** Decisions with a complete prior pool and initially feasible starting plan (true disruption cohort). */
  evaluatedDecisions: number;
  initiallyFeasibleDecisions: number;
  initiallyInfeasibleDecisions: number;
  evaluatedWithOpponentPool: number;
  abstainedDecisions: number;
  coverageRate: number;
  initiallyFeasibleCoverageRate: number;
  abstentions: AbstentionBreakdown;
  totalValidDisruptionsTested: number;
  totalOpponentInfeasibleExcluded: number;
  decisionsFlaggedVulnerable: number;
  decisionsBrokenByObserved: number;
  flaggedAndBrokenByObserved: number;
  repairsGenerated: number;
  repairsSurvivingObserved: number;
  repairsWithRemainingVulnerability: number;
  runtimeMs: number;
  roleBreakdownOfBreaks: Record<CompetitiveRole, number>;
  /** Non-degenerate pre-observation baselines evaluated strictly on initially feasible decisions. */
  baselines: {
    noIntervention: BaselineSummary;
    fullAdversarialWithRepairs: BaselineSummary;
  };
  /** Pre-observation comparison of multiple repair-ranking rules (none see Game g actions). */
  repairRankingComparison: Record<RepairRankingStrategyKey, RepairRankingStrategySummary>;
  /** Documents that stress.repairs comes from the single representative breaking intervention. */
  repairRankingNote: string;
  /** Explains why degenerate baselines were excluded instead of padded as distinct strategies. */
  degenerateBaselinesNote: string;
  /** Post-observation references (heuristics clearly separated from the exact bipartite feasibility upper bound). */
  hindsightReferences: {
    hindsightGreedyHeuristic: HindsightReferenceSummary;
    hindsightFrequencyHeuristic: HindsightReferenceSummary;
    /** Genuine mathematical upper bound: does ANY legal 5-role composition exist in pools.c9 \ observedBlocked? */
    exactHindsightFeasibilityBound: HindsightReferenceSummary;
  };
  pairedBootstrap95: {
    samples: number;
    seed: number;
    seriesCount: number;
    adversarialVsNoInterventionBreakReduction: { low: number; high: number } | null;
  } | null;
  strongestCase: CaseStudyCandidate | null;
}

export interface StressUtilityEvaluation {
  method: "retrospective-stress-utility-v3-full-set-feasible-only";
  note: string;
  roleEvidenceSummary: {
    totalPlayerGameRows: number;
    boxScoreRows: number;
    championInferredRows: number;
    unknownRoleRows: number;
  };
  totalSeries: number;
  seriesReachingGame3Plus: number;
  eligibleLaterGames: { g3: number; g4: number; g5: number; total: number };
  preSeriesPlanning: ProtocolSummary;
  betweenGameCoaching: ProtocolSummary;
}

function emptyRoleRecord(): Record<CompetitiveRole, number> {
  return { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };
}

function emptyBaseline(): BaselineSummary {
  return {
    decisionsEvaluated: 0,
    flaggedVulnerable: 0,
    observedBreaks: 0,
    truePositives: 0,
    falsePositives: 0,
    survivedObservedAfterAction: 0,
  };
}

function buildPreSeriesRolePools(
  rows: readonly GridPlayerGameRecord[],
  side: "c9" | "opponent",
  opponentId: string,
): PreSeriesPoolBuild {
  const byRole: Record<CompetitiveRole, Set<string>> = {
    top: new Set(),
    jungle: new Set(),
    mid: new Set(),
    bot: new Set(),
    support: new Set(),
  };
  const countsByChampionRole = new Map<string, number>();
  const countsByChampion = new Map<string, number>();
  const seriesSet = new Set<string>();
  const gameSet = new Set<string>();
  let boxScoreRoleRows = 0;
  let championInferredRoleRows = 0;
  let unknownRoleRows = 0;

  for (const row of rows) {
    if (row.team !== side) continue;
    if (side === "opponent" && row.opponentId !== opponentId) continue;
    seriesSet.add(row.seriesId);
    gameSet.add(`${row.seriesId}:${row.gameIndex}`);
    countsByChampion.set(row.championId, (countsByChampion.get(row.championId) ?? 0) + 1);
    if (row.roleSource === "box-score") boxScoreRoleRows += 1;
    else if (row.roleSource === "champion-inferred") championInferredRoleRows += 1;
    else unknownRoleRows += 1;

    if (!row.role) continue;
    byRole[row.role].add(row.championId);
    const key = `${row.role}:${row.championId}`;
    countsByChampionRole.set(key, (countsByChampionRole.get(key) ?? 0) + 1);
  }

  const rawPools: RolePools = {
    top: [...byRole.top].sort((a, b) => a.localeCompare(b)),
    jungle: [...byRole.jungle].sort((a, b) => a.localeCompare(b)),
    mid: [...byRole.mid].sort((a, b) => a.localeCompare(b)),
    bot: [...byRole.bot].sort((a, b) => a.localeCompare(b)),
    support: [...byRole.support].sort((a, b) => a.localeCompare(b)),
  };
  const missingRoles = COMPETITIVE_ROLES.filter((role) => rawPools[role].length === 0);
  return {
    pools: rolePoolsCoverAllRoles(rawPools) ? rawPools : null,
    rawPools,
    countsByChampionRole,
    countsByChampion,
    gamesObserved: gameSet.size,
    seriesObserved: seriesSet.size,
    boxScoreRoleRows,
    championInferredRoleRows,
    unknownRoleRows,
    missingRoles,
  };
}

/** Construct a legal 5-champion C9 plan strictly from prior observed role pools (no target-game info). */
function buildFrequencyPlan(
  poolInfo: PreSeriesPoolBuild,
  spent: ReadonlySet<string>,
): string[] | null {
  if (!poolInfo.pools) return null;
  const chosen: string[] = [];
  const used = new Set<string>(spent);
  // Fill most constrained role first so flex champions don't starve tight roles.
  const orderedRoles = [...COMPETITIVE_ROLES].sort(
    (a, b) =>
      poolInfo.pools![a].filter((id) => !spent.has(id)).length
      - poolInfo.pools![b].filter((id) => !spent.has(id)).length,
  );
  for (const role of orderedRoles) {
    const candidates = poolInfo.pools[role]
      .filter((id) => !used.has(id))
      .sort((a, b) => {
        const ca = poolInfo.countsByChampionRole.get(`${role}:${a}`) ?? 0;
        const cb = poolInfo.countsByChampionRole.get(`${role}:${b}`) ?? 0;
        return cb - ca || a.localeCompare(b);
      });
    if (candidates.length === 0) return null;
    chosen.push(candidates[0]);
    used.add(candidates[0]);
  }
  return assignRoles(chosen, poolInfo.pools).length === 5 ? chosen : null;
}

function greedySubstitute(
  plan: readonly string[],
  pools: RolePools,
  blocked: ReadonlySet<string>,
): string[] {
  const next = [...plan];
  const allPoolIds = [...new Set(COMPETITIVE_ROLES.flatMap((role) => [...pools[role]]))].sort((a, b) => a.localeCompare(b));
  for (let i = 0; i < next.length; i += 1) {
    if (!blocked.has(next[i])) continue;
    const replacement = allPoolIds.find((id) => !blocked.has(id) && !next.includes(id));
    if (replacement) next[i] = replacement;
  }
  return next;
}

function frequencySubstitute(
  plan: readonly string[],
  poolInfo: PreSeriesPoolBuild,
  blocked: ReadonlySet<string>,
): string[] {
  if (!poolInfo.pools) return [...plan];
  const next = [...plan];
  const allPoolIds = [...new Set(COMPETITIVE_ROLES.flatMap((role) => [...poolInfo.pools![role]]))].sort((a, b) => {
    const ca = poolInfo.countsByChampion.get(a) ?? 0;
    const cb = poolInfo.countsByChampion.get(b) ?? 0;
    return cb - ca || a.localeCompare(b);
  });
  for (let i = 0; i < next.length; i += 1) {
    if (!blocked.has(next[i])) continue;
    const replacement = allPoolIds.find((id) => !blocked.has(id) && !next.includes(id));
    if (replacement) next[i] = replacement;
  }
  return next;
}

function seriesBootstrapDiff(
  seriesMap: Map<string, { a: number; b: number; total: number }>,
  seed = 20261229,
  samples = 800,
): { low: number; high: number } | null {
  const rows = [...seriesMap.values()].filter((row) => row.total > 0);
  if (rows.length < 8) return null;
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const diffs: number[] = [];
  for (let sample = 0; sample < samples; sample += 1) {
    let a = 0;
    let b = 0;
    let total = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[Math.floor(next() * rows.length)];
      a += row.a;
      b += row.b;
      total += row.total;
    }
    diffs.push(total === 0 ? 0 : (a - b) / total);
  }
  diffs.sort((x, y) => x - y);
  return {
    low: diffs[Math.floor(0.025 * (diffs.length - 1))],
    high: diffs[Math.floor(0.975 * (diffs.length - 1))],
  };
}

/**
 * Canonical, order-independent set of ALL observed opponent bans and picks for Game g.
 * Action ordering inside the game is unavailable, so we evaluate the entire set together.
 */
function collectObservedInterventions(
  gameIndex: 1 | 2 | 3 | 4 | 5,
  draft: HistoricalDraft,
): Disruption[] {
  const bans = [...new Set(draft.opponentBans)].sort((a, b) => a.localeCompare(b));
  const picks = [...new Set(draft.opponentPicks)].sort((a, b) => a.localeCompare(b));
  return [
    ...bans.map((championId): Disruption => ({ kind: "ban", championId, gameIndex })),
    ...picks.map((championId): Disruption => ({ kind: "pick", championId, gameIndex })),
  ];
}

/**
 * Evaluate whether a series state survives the COMPLETE observed Game g opponent
 * intervention set (all bans AND all picks simultaneously, independent of array order).
 */
function survivesFullObservedSet(
  state: ReturnType<typeof createEmptySeries>,
  targetGameIndex: 1 | 2 | 3 | 4 | 5,
  draft: HistoricalDraft,
  spent: ReadonlySet<string>,
  pools: { c9: RolePools; opponent: RolePools },
): boolean {
  const game = state.games.find((g) => g.gameIndex === targetGameIndex);
  if (!game) return false;
  const plan = game.plannedPicks;
  const allBans = new Set(draft.opponentBans);
  const allPicks = new Set(draft.opponentPicks);
  if (plan.some((id) => spent.has(id) || allBans.has(id) || allPicks.has(id))) {
    return false;
  }
  const mergedState = {
    ...state,
    games: state.games.map((g) =>
      g.gameIndex === targetGameIndex
        ? {
            ...g,
            priorityBans: [...new Set([...g.priorityBans, ...allBans])].sort((a, b) => a.localeCompare(b)),
            opponentPicks: [...new Set([...g.opponentPicks, ...allPicks])].sort((a, b) => a.localeCompare(b)),
          }
        : g,
    ),
  };
  // Verify C9-side legality and role feasibility with ALL observed bans and picks applied.
  // We pass opponent: null so unseen real opponent picks outside our incomplete prior estimate
  // are never falsely counted as breaking C9's plan.
  return evaluatePlanFeasibility(mergedState, { c9: pools.c9, opponent: null }).feasible;
}

/**
 * Compute the exact worst-case uncovered-role deficit across breaking scenarios
 * via bipartite role matching (never relying on witness.roles, which is empty for
 * legality-collision witnesses).
 */
export function computeMaxUncoveredRoleDeficit(
  poolsC9: RolePools,
  spent: ReadonlySet<string>,
  targetGameIndex: 1 | 2 | 3 | 4 | 5,
  breakingSets: ReadonlyArray<{ disruptions: readonly Disruption[] }>,
  existingGameBans: readonly string[] = [],
  existingGameOppPicks: readonly string[] = [],
): number {
  let maxDeficit = 0;
  for (const entry of breakingSets) {
    const blocked = new Set([...spent, ...existingGameBans, ...existingGameOppPicks]);
    for (const d of entry.disruptions) {
      if (d.gameIndex === targetGameIndex) blocked.add(d.championId);
    }
    const result = analyzeRoleFeasibility({
      gamesRemaining: 1,
      rolePools: poolsC9,
      unavailableChampionIds: [...blocked],
    });
    const deficit = COMPETITIVE_ROLES.reduce((sum, role) => sum + result.perRole[role].shortage, 0);
    if (deficit > maxDeficit) maxDeficit = deficit;
  }
  return maxDeficit;
}

function emptyHindsight(): HindsightReferenceSummary {
  return { decisionsEvaluated: 0, survivedWithHindsight: 0 };
}

function emptyRepairRanking(): RepairRankingStrategySummary {
  return { repairsSelected: 0, survivedFullObserved: 0, totalRemainingBreaks: 0, averageRemainingBreaks: null };
}

function runProtocol(
  protocol: "pre-series-planning" | "between-game-coaching",
  seriesBuckets: Array<{
    seriesId: string;
    opponentId: string;
    startDate: string;
    endDate: string;
    drafts: HistoricalDraft[];
  }>,
  allPlayerRows: readonly GridPlayerGameRecord[],
): ProtocolSummary {
  const startMs = Date.now();
  const seriesByEnd = new Map<string, { startDate: string; endDate: string; rows: GridPlayerGameRecord[] }>();
  for (const row of allPlayerRows) {
    if (!isValidCalendarDate(row.date)) continue;
    const entry = seriesByEnd.get(row.seriesId) ?? { startDate: row.date, endDate: row.date, rows: [] };
    if (row.date < entry.startDate) entry.startDate = row.date;
    if (row.date > entry.endDate) entry.endDate = row.date;
    entry.rows.push(row);
    seriesByEnd.set(row.seriesId, entry);
  }

  const abstentions: AbstentionBreakdown = {
    invalidOrMissingDate: 0,
    incompletePriorC9Pool: 0,
    incompletePriorOpponentPool: 0,
    cannotBuildPreSeriesPlan: 0,
    initialPlanInfeasible: 0,
    initialPlanSpentCollision: 0,
    initialPlanLockedPoolMissing: 0,
  };
  const roleBreakdownOfBreaks = emptyRoleRecord();
  const baselines = {
    noIntervention: emptyBaseline(),
    fullAdversarialWithRepairs: emptyBaseline(),
  };
  const repairRankingComparison: Record<RepairRankingStrategyKey, RepairRankingStrategySummary> = {
    minimumEdits: emptyRepairRanking(),
    maximumRemainingFlexibility: emptyRepairRanking(),
    maximumValidDisruptionSurvival: emptyRepairRanking(),
    minimumBreakingScenarioCount: emptyRepairRanking(),
    minimumWorstCaseUncoveredRoles: emptyRepairRanking(),
    opponentWeightedResilience: emptyRepairRanking(),
  };
  const hindsightReferences = {
    hindsightGreedyHeuristic: emptyHindsight(),
    hindsightFrequencyHeuristic: emptyHindsight(),
    exactHindsightFeasibilityBound: emptyHindsight(),
  };

  let eligibleSeries = 0;
  let eligibleDecisions = 0;
  let evaluatedDecisions = 0;
  let initiallyFeasibleDecisions = 0;
  let initiallyInfeasibleDecisions = 0;
  let evaluatedWithOpponentPool = 0;
  let totalValidDisruptionsTested = 0;
  let totalOpponentInfeasibleExcluded = 0;
  let decisionsFlaggedVulnerable = 0;
  let decisionsBrokenByObserved = 0;
  let flaggedAndBrokenByObserved = 0;
  let repairsGenerated = 0;
  let repairsSurvivingObserved = 0;
  let repairsWithRemainingVulnerability = 0;
  let strongestCase: CaseStudyCandidate | null = null;

  const seriesVsNone = new Map<string, { a: number; b: number; total: number }>();

  for (const bucket of seriesBuckets) {
    const ordered = [...bucket.drafts].sort((a, b) => a.seriesGameIndex - b.seriesGameIndex);
    if (ordered.length < 3) continue;
    eligibleSeries += 1;

    const basePriorRows: GridPlayerGameRecord[] = [];
    for (const [sid, meta] of seriesByEnd.entries()) {
      if (sid === bucket.seriesId) continue;
      if (meta.endDate < bucket.startDate) basePriorRows.push(...meta.rows);
    }

    // Separate historical opponent BAN counts from completed prior series drafts (never future/target games).
    const basePriorOppBanCounts = new Map<string, number>();
    for (const other of seriesBuckets) {
      if (other.seriesId === bucket.seriesId || other.opponentId !== bucket.opponentId) continue;
      if (other.endDate >= bucket.startDate) continue;
      for (const d of other.drafts) {
        for (const banId of d.opponentBans) {
          basePriorOppBanCounts.set(banId, (basePriorOppBanCounts.get(banId) ?? 0) + 1);
        }
      }
    }

    for (let idx = 2; idx < ordered.length; idx += 1) {
      const target = ordered[idx];
      eligibleDecisions += 1;

      if (!isValidCalendarDate(target.date)) {
        abstentions.invalidOrMissingDate += 1;
        continue;
      }

      const priorGamesOfSeries = ordered.slice(0, idx);
      // Protocol A uses strictly pre-series rows only (endDate(T) < startDate(S)).
      // Protocol B additionally includes completed earlier games (1..g-1) of the current series,
      // which are legitimately observed before the Game g coaching decision (never Game g or later).
      const trainingRows = protocol === "between-game-coaching"
        ? [
            ...basePriorRows,
            ...allPlayerRows.filter(
              (row) => row.seriesId === bucket.seriesId && row.gameIndex < target.seriesGameIndex,
            ),
          ]
        : basePriorRows;
      const oppBanCounts = new Map(basePriorOppBanCounts);
      if (protocol === "between-game-coaching") {
        for (const prevDraft of priorGamesOfSeries) {
          for (const banId of prevDraft.opponentBans) {
            oppBanCounts.set(banId, (oppBanCounts.get(banId) ?? 0) + 1);
          }
        }
      }

      const c9PoolInfo = buildPreSeriesRolePools(trainingRows, "c9", bucket.opponentId);
      const oppPoolInfo = buildPreSeriesRolePools(trainingRows, "opponent", bucket.opponentId);

      if (!c9PoolInfo.pools) {
        abstentions.incompletePriorC9Pool += 1;
        continue;
      }
      if (!oppPoolInfo.pools) {
        abstentions.incompletePriorOpponentPool += 1;
        continue;
      }

      const spent = new Set(priorGamesOfSeries.flatMap((g) => [...g.ourPicks, ...g.opponentPicks]));
      // Neither protocol ever inspects target.ourPicks to construct the plan.
      const candidatePlan = buildFrequencyPlan(c9PoolInfo, protocol === "between-game-coaching" ? spent : new Set());
      if (!candidatePlan) {
        abstentions.cannotBuildPreSeriesPlan += 1;
        continue;
      }

      let state = createEmptySeries({
        format: ordered.length > 3 ? "Bo5" : "Bo3",
        opponentId: bucket.opponentId,
        patch: target.patch,
      });
      state = {
        ...state,
        games: state.games.map((game) => {
          const hist = priorGamesOfSeries.find((g) => g.seriesGameIndex === game.gameIndex);
          if (hist) {
            return {
              ...game,
              plannedPicks: [...hist.ourPicks],
              opponentPicks: [...hist.opponentPicks],
              priorityBans: [...hist.opponentBans],
            };
          }
          if (game.gameIndex === target.seriesGameIndex) {
            return { ...game, plannedPicks: [...candidatePlan] };
          }
          return game;
        }),
        lockedGames: priorGamesOfSeries.map((g) => g.seriesGameIndex),
        activeGameIndex: target.seriesGameIndex,
      };

      const pools = { c9: c9PoolInfo.pools, opponent: oppPoolInfo.pools };
      // Check initial plan feasibility BEFORE running disruption testing or observed-break attribution.
      // Plans that are already infeasible (spent collision or missing locked-game roles) are excluded
      // from the disruption cohort rather than inflating vulnerabilities or observed opponent breaks.
      const initialCheck = evaluatePlanFeasibility(state, pools);
      const hasSpentCollision = candidatePlan.some((id) => spent.has(id));
      if (!initialCheck.feasible) {
        initiallyInfeasibleDecisions += 1;
        abstentions.initialPlanInfeasible += 1;
        if (hasSpentCollision) abstentions.initialPlanSpentCollision += 1;
        else abstentions.initialPlanLockedPoolMissing += 1;
        continue;
      }

      const stress = stressTestPlan(state, pools, 1);
      if (stress.status === "already-impossible") {
        initiallyInfeasibleDecisions += 1;
        abstentions.initialPlanInfeasible += 1;
        if (hasSpentCollision) abstentions.initialPlanSpentCollision += 1;
        else abstentions.initialPlanLockedPoolMissing += 1;
        continue;
      }

      initiallyFeasibleDecisions += 1;
      evaluatedDecisions += 1;
      evaluatedWithOpponentPool += 1;
      totalValidDisruptionsTested += stress.testedDisruptions;
      totalOpponentInfeasibleExcluded += stress.opponentInfeasibleDisruptions;

      const observedInterventions = collectObservedInterventions(target.seriesGameIndex, target);
      const observedBlocked = new Set([...spent, ...target.opponentBans, ...target.opponentPicks]);
      const originalSurvivedObserved = survivesFullObservedSet(state, target.seriesGameIndex, target, spent, pools);
      const observedBroke = !originalSurvivedObserved;
      const flagged = stress.status === "breaks-after-tested-actions";

      if (flagged) decisionsFlaggedVulnerable += 1;
      if (observedBroke) decisionsBrokenByObserved += 1;
      if (flagged && observedBroke) flaggedAndBrokenByObserved += 1;

      for (const role of stress.witness?.roles ?? []) {
        roleBreakdownOfBreaks[role] += 1;
      }

      // Baseline 1: No intervention (pre-observation)
      baselines.noIntervention.decisionsEvaluated += 1;
      if (observedBroke) baselines.noIntervention.observedBreaks += 1;
      else baselines.noIntervention.survivedObservedAfterAction += 1;

      // Post-observation hindsight references:
      // 1) Hindsight heuristics (NOT mathematical upper bounds; can miss valid flex reassignments).
      const greedyHindsightPlan = greedySubstitute(candidatePlan, pools.c9, observedBlocked);
      const greedyHindsightOk = assignRoles(greedyHindsightPlan, pools.c9).length === 5 && greedyHindsightPlan.every((id) => !observedBlocked.has(id));
      hindsightReferences.hindsightGreedyHeuristic.decisionsEvaluated += 1;
      if (greedyHindsightOk) hindsightReferences.hindsightGreedyHeuristic.survivedWithHindsight += 1;

      const freqHindsightPlan = frequencySubstitute(candidatePlan, c9PoolInfo, observedBlocked);
      const freqHindsightOk = assignRoles(freqHindsightPlan, pools.c9).length === 5 && freqHindsightPlan.every((id) => !observedBlocked.has(id));
      hindsightReferences.hindsightFrequencyHeuristic.decisionsEvaluated += 1;
      if (freqHindsightOk) hindsightReferences.hindsightFrequencyHeuristic.survivedWithHindsight += 1;

      // 2) Genuine mathematical upper bound: exact bipartite matching over pools.c9 \ observedBlocked.
      const exactBoundOk = analyzeRoleFeasibility({
        gamesRemaining: 1,
        rolePools: pools.c9,
        unavailableChampionIds: [...observedBlocked],
      }).feasible;
      hindsightReferences.exactHindsightFeasibilityBound.decisionsEvaluated += 1;
      if (exactBoundOk) hindsightReferences.exactHindsightFeasibilityBound.survivedWithHindsight += 1;

      // Baseline 4: Full adversarial verification with matched pre-observation repairs
      baselines.fullAdversarialWithRepairs.decisionsEvaluated += 1;
      if (flagged) baselines.fullAdversarialWithRepairs.flaggedVulnerable += 1;
      if (observedBroke) baselines.fullAdversarialWithRepairs.observedBreaks += 1;
      if (flagged && observedBroke) baselines.fullAdversarialWithRepairs.truePositives += 1;
      if (flagged && !observedBroke) baselines.fullAdversarialWithRepairs.falsePositives += 1;

      let repairFound = false;
      let repairSurvivedObserved = false;
      let repairRemainingBreaks: number | null = null;
      let repairChangedSelections: number | null = null;
      const repairPool = stress.candidateRepairs.length > 0 ? stress.candidateRepairs : stress.repairs;
      if (repairPool.length > 0) {
        repairFound = true;
        repairsGenerated += 1;
        // Pre-observation scoring of the deduplicated union of repairs across ALL budget-1 breaking scenarios.
        const evaluatedRepairs = repairPool.map((repair, idx) => {
          const repairedState = previewRepair(state, repair);
          const reStress = stressTestPlan(repairedState, pools, 1);
          const targetGame = repairedState.games.find((g) => g.gameIndex === target.seriesGameIndex);
          const repairedBlocked = new Set([...spent, ...(targetGame?.plannedPicks ?? [])]);
          const remainingFlexibility = COMPETITIVE_ROLES.reduce(
            (sum, role) => sum + pools.c9[role].filter((id) => !repairedBlocked.has(id)).length,
            0,
          );
          // Sum across ALL breaking action sets (not just the single representative breakingDisruptions),
          // weighting bans by historical opponent BAN frequency and picks by historical opponent PICK frequency.
          const oppWeightedBreakRisk = reStress.breakingSets.reduce((setSum, entry) => {
            const setWeight = entry.disruptions.reduce((dSum, d) => {
              const freq = d.kind === "ban"
                ? (oppBanCounts.get(d.championId) ?? 0)
                : (oppPoolInfo.countsByChampion.get(d.championId) ?? 0);
              return dSum + freq + 1;
            }, 0);
            return setSum + setWeight;
          }, 0);
          // Genuine worst-case severity: recompute exact bipartite role-coverage deficit under
          // each breaking disruption (never rely on witness.roles, which is empty for direct blocks).
          const worstCaseUncoveredRoles = computeMaxUncoveredRoleDeficit(
            pools.c9,
            spent,
            target.seriesGameIndex,
            reStress.breakingSets,
            targetGame?.priorityBans ?? [],
            targetGame?.opponentPicks ?? [],
          );
          return {
            idx,
            repair,
            repairedState,
            reStress,
            remainingFlexibility,
            oppWeightedBreakRisk,
            worstCaseUncoveredRoles,
            survivedObserved: survivesFullObservedSet(repairedState, target.seriesGameIndex, target, spent, pools),
          };
        });

        const picks: Record<RepairRankingStrategyKey, (typeof evaluatedRepairs)[number]> = {
          minimumEdits: [...evaluatedRepairs].sort(
            (a, b) => a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
          maximumRemainingFlexibility: [...evaluatedRepairs].sort(
            (a, b) => b.remainingFlexibility - a.remainingFlexibility || a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
          maximumValidDisruptionSurvival: [...evaluatedRepairs].sort(
            (a, b) => b.reStress.survivedDisruptions - a.reStress.survivedDisruptions || a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
          minimumBreakingScenarioCount: [...evaluatedRepairs].sort(
            (a, b) => a.reStress.breakingDisruptionCount - b.reStress.breakingDisruptionCount || a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
          minimumWorstCaseUncoveredRoles: [...evaluatedRepairs].sort(
            (a, b) => a.worstCaseUncoveredRoles - b.worstCaseUncoveredRoles || a.reStress.breakingDisruptionCount - b.reStress.breakingDisruptionCount || a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
          opponentWeightedResilience: [...evaluatedRepairs].sort(
            (a, b) => a.oppWeightedBreakRisk - b.oppWeightedBreakRisk || a.repair.changedSelections - b.repair.changedSelections || a.idx - b.idx,
          )[0],
        };

        for (const [key, chosen] of Object.entries(picks) as Array<[RepairRankingStrategyKey, (typeof evaluatedRepairs)[number]]>) {
          const bucketSummary = repairRankingComparison[key];
          bucketSummary.repairsSelected += 1;
          if (chosen.survivedObserved) bucketSummary.survivedFullObserved += 1;
          bucketSummary.totalRemainingBreaks += chosen.reStress.breakingDisruptionCount;
          bucketSummary.averageRemainingBreaks = bucketSummary.totalRemainingBreaks / bucketSummary.repairsSelected;
        }

        const primary = picks.minimumEdits;
        repairChangedSelections = primary.repair.changedSelections;
        repairRemainingBreaks = primary.reStress.breakingDisruptionCount;
        if (primary.reStress.breakingDisruptionCount > 0) repairsWithRemainingVulnerability += 1;
        if (primary.survivedObserved) {
          repairSurvivedObserved = true;
          repairsSurvivingObserved += 1;
          baselines.fullAdversarialWithRepairs.survivedObservedAfterAction += 1;
        }
      } else if (!observedBroke) {
        baselines.fullAdversarialWithRepairs.survivedObservedAfterAction += 1;
      }

      // Track paired bootstrap survival rates (full adversarial vs no-intervention)
      const advSurvived = (repairFound ? repairSurvivedObserved : !observedBroke) ? 1 : 0;
      const noneSurvived = observedBroke ? 0 : 1;
      const prevNone = seriesVsNone.get(bucket.seriesId) ?? { a: 0, b: 0, total: 0 };
      seriesVsNone.set(bucket.seriesId, { a: prevNone.a + advSurvived, b: prevNone.b + noneSurvived, total: prevNone.total + 1 });

      // Select strongest legitimate case using explicit non-identifying criteria:
      // prefer flagged + observed break + repair survives FULL observed intervention set + lowest changedSelections.
      const scoreCase = (c: CaseStudyCandidate) =>
        (c.repairSurvivedSameObserved ? 8 : 0)
        + (c.flaggedBeforeObserved && c.observedInterventionBrokePlan ? 4 : 0)
        + (c.breakingDisruptionsFound > 0 ? 2 : 0)
        + (c.gameIndex === 5 ? 1 : 0);

      const candidate: CaseStudyCandidate = {
        seriesId: bucket.seriesId,
        opponentId: bucket.opponentId,
        gameIndex: target.seriesGameIndex as 3 | 4 | 5,
        year: target.date.slice(0, 4),
        priorC9Series: c9PoolInfo.seriesObserved,
        priorOpponentSeries: oppPoolInfo.seriesObserved,
        plannedPicksCount: candidatePlan.length,
        observedBansCount: target.opponentBans.length,
        observedPicksCount: target.opponentPicks.length,
        observedInterventionCount: observedInterventions.length,
        validDisruptionsTested: stress.testedDisruptions,
        opponentInfeasibleExcluded: stress.opponentInfeasibleDisruptions,
        breakingDisruptionsFound: stress.breakingDisruptionCount,
        flaggedBeforeObserved: flagged,
        observedInterventionBrokePlan: observedBroke,
        breakingActionKinds: stress.breakingDisruptions.map((d) => ({
          kind: d.kind,
          role: COMPETITIVE_ROLES.find((r) => pools.c9[r].includes(d.championId)) ?? "unknown",
        })),
        repairFound,
        repairChangedSelections,
        repairSurvivedSameObserved: repairSurvivedObserved,
        repairRemainingBreaks,
      };
      if (!strongestCase || scoreCase(candidate) > scoreCase(strongestCase)) {
        strongestCase = candidate;
      }
    }
  }

  const abstainedDecisions = eligibleDecisions - evaluatedDecisions;
  return {
    protocol,
    eligibleSeries,
    eligibleDecisions,
    evaluatedDecisions,
    initiallyFeasibleDecisions,
    initiallyInfeasibleDecisions,
    evaluatedWithOpponentPool,
    abstainedDecisions,
    coverageRate: eligibleDecisions === 0 ? 0 : evaluatedDecisions / eligibleDecisions,
    initiallyFeasibleCoverageRate: eligibleDecisions === 0 ? 0 : initiallyFeasibleDecisions / eligibleDecisions,
    abstentions,
    totalValidDisruptionsTested,
    totalOpponentInfeasibleExcluded,
    decisionsFlaggedVulnerable,
    decisionsBrokenByObserved,
    flaggedAndBrokenByObserved,
    repairsGenerated,
    repairsSurvivingObserved,
    repairsWithRemainingVulnerability,
    runtimeMs: Date.now() - startMs,
    roleBreakdownOfBreaks,
    baselines,
    repairRankingComparison,
    repairRankingNote:
      "Candidate repairs are the deduplicated union (stress.candidateRepairs) across all budget-1 breaking scenarios found by stressTestPlan, not just ranked[0].repairs. Multi-action (budget >= 2) repairs are not yet enumerated.",
    degenerateBaselinesNote:
      "Excluded 5 degenerate baselines: availabilityCountOnly, independentRoleDepth, and exactMatchNoAdversarial are identically false on an initially feasible cohort (and reuse noIntervention survival); reactive pre-observation greedy/frequency substitutions are no-ops when the starting plan is already disjoint from spent champions.",
    hindsightReferences,
    pairedBootstrap95: seriesVsNone.size >= 8
      ? {
          samples: 800,
          seed: 20261229,
          seriesCount: seriesVsNone.size,
          adversarialVsNoInterventionBreakReduction: seriesBootstrapDiff(seriesVsNone),
        }
      : null,
    strongestCase,
  };
}

/**
 * Leakage-free retrospective stress-utility evaluation using strictly pre-series
 * observed role pools (endDate(T) < startDate(S)). Never substitutes illustrative pools.
 */
export function evaluateRetrospectiveStressUtility(
  drafts: readonly HistoricalDraft[],
  playerGames: readonly GridPlayerGameRecord[],
): StressUtilityEvaluation {
  const bySeries = new Map<string, { seriesId: string; opponentId: string; startDate: string; endDate: string; drafts: HistoricalDraft[] }>();
  for (const draft of drafts) {
    if (!isValidCalendarDate(draft.date)) continue;
    const matchKey = draft.matchId.replace(/-g\d+$/, "").split(":")[0] || draft.matchId;
    const existing = bySeries.get(matchKey) ?? {
      seriesId: matchKey,
      opponentId: draft.opponentId,
      startDate: draft.date,
      endDate: draft.date,
      drafts: [],
    };
    if (draft.date < existing.startDate) existing.startDate = draft.date;
    if (draft.date > existing.endDate) existing.endDate = draft.date;
    existing.drafts.push(draft);
    bySeries.set(matchKey, existing);
  }

  const seriesBuckets = [...bySeries.values()].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate) || a.seriesId.localeCompare(b.seriesId),
  );
  const eligibleLaterGames = { g3: 0, g4: 0, g5: 0, total: 0 };
  let seriesReachingGame3Plus = 0;
  for (const bucket of seriesBuckets) {
    if (bucket.drafts.length < 3) continue;
    seriesReachingGame3Plus += 1;
    for (const d of bucket.drafts) {
      if (d.seriesGameIndex === 3) { eligibleLaterGames.g3 += 1; eligibleLaterGames.total += 1; }
      if (d.seriesGameIndex === 4) { eligibleLaterGames.g4 += 1; eligibleLaterGames.total += 1; }
      if (d.seriesGameIndex === 5) { eligibleLaterGames.g5 += 1; eligibleLaterGames.total += 1; }
    }
  }

  const roleEvidenceSummary = {
    totalPlayerGameRows: playerGames.length,
    boxScoreRows: playerGames.filter((r) => r.roleSource === "box-score").length,
    championInferredRows: playerGames.filter((r) => r.roleSource === "champion-inferred").length,
    unknownRoleRows: playerGames.filter((r) => r.role === null || r.roleSource === "unknown").length,
  };

  return {
    method: "retrospective-stress-utility-v3-full-set-feasible-only",
    note: "Uses strictly pre-series observed role pools (endDate(T) < startDate(S)), excludes initially infeasible plans from the disruption cohort, verifies repairs against the COMPLETE order-independent observed Game g intervention set, and reports only non-degenerate pre-observation baselines. Post-observation hindsight heuristics are separated from the exact bipartite feasibility upper bound.",
    roleEvidenceSummary,
    totalSeries: seriesBuckets.length,
    seriesReachingGame3Plus,
    eligibleLaterGames,
    preSeriesPlanning: runProtocol("pre-series-planning", seriesBuckets, playerGames),
    betweenGameCoaching: runProtocol("between-game-coaching", seriesBuckets, playerGames),
  };
}
