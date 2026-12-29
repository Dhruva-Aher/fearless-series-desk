import { isValidCalendarDate } from "@/lib/analytics/league-ban-eval";
import { assignRoles } from "@/lib/draft/composition";
import { createEmptySeries } from "@/lib/fearless/engine";
import type { GridPlayerGameRecord } from "@/lib/grid/players";
import { COMPETITIVE_ROLES, rolePoolsCoverAllRoles, type RolePools } from "@/lib/scenario/feasibility";
import {
  classifyDisruption,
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
}

export interface BaselineSummary {
  decisionsEvaluated: number;
  flaggedVulnerable: number;
  observedBreaks: number;
  truePositives: number;
  falsePositives: number;
  survivedObservedAfterAction: number;
}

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
  evaluatedDecisions: number;
  evaluatedWithOpponentPool: number;
  abstainedDecisions: number;
  coverageRate: number;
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
  baselines: {
    noIntervention: BaselineSummary;
    availabilityCountOnly: BaselineSummary;
    independentRoleDepth: BaselineSummary;
    greedyFirstAvailable: BaselineSummary;
    frequencySubstitution: BaselineSummary;
    exactMatchNoAdversarial: BaselineSummary;
    fullAdversarialWithRepairs: BaselineSummary;
  };
  pairedBootstrap95: {
    samples: number;
    seed: number;
    seriesCount: number;
    adversarialVsNoInterventionBreakReduction: { low: number; high: number } | null;
    adversarialVsGreedyBreakReduction: { low: number; high: number } | null;
  } | null;
  strongestCase: CaseStudyCandidate | null;
}

export interface StressUtilityEvaluation {
  method: "retrospective-stress-utility-v2-series-closed";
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

function matchObservedDisruption(
  plan: readonly string[],
  gameIndex: 1 | 2 | 3 | 4 | 5,
  draft: HistoricalDraft,
): Disruption | null {
  // Game-level set membership only (action order is not fabricated).
  const bannedHit = draft.opponentBans.find((id) => plan.includes(id));
  if (bannedHit) return { kind: "ban", championId: bannedHit, gameIndex };
  const pickedHit = draft.opponentPicks.find((id) => plan.includes(id));
  if (pickedHit) return { kind: "pick", championId: pickedHit, gameIndex };
  return null;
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
  };
  const roleBreakdownOfBreaks = emptyRoleRecord();
  const baselines = {
    noIntervention: emptyBaseline(),
    availabilityCountOnly: emptyBaseline(),
    independentRoleDepth: emptyBaseline(),
    greedyFirstAvailable: emptyBaseline(),
    frequencySubstitution: emptyBaseline(),
    exactMatchNoAdversarial: emptyBaseline(),
    fullAdversarialWithRepairs: emptyBaseline(),
  };

  let eligibleSeries = 0;
  let eligibleDecisions = 0;
  let evaluatedDecisions = 0;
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
  const seriesVsGreedy = new Map<string, { a: number; b: number; total: number }>();

  for (const bucket of seriesBuckets) {
    const ordered = [...bucket.drafts].sort((a, b) => a.seriesGameIndex - b.seriesGameIndex);
    if (ordered.length < 3) continue;
    eligibleSeries += 1;

    const basePriorRows: GridPlayerGameRecord[] = [];
    for (const [sid, meta] of seriesByEnd.entries()) {
      if (sid === bucket.seriesId) continue;
      if (meta.endDate < bucket.startDate) basePriorRows.push(...meta.rows);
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
      const stress = stressTestPlan(state, pools, 1);
      if (stress.status === "already-impossible" && protocol === "pre-series-planning") {
        // Pre-series plan collided with an earlier spent champion; count as observed break under no-intervention.
        evaluatedDecisions += 1;
        evaluatedWithOpponentPool += 1;
        decisionsFlaggedVulnerable += 1;
        decisionsBrokenByObserved += 1;
        flaggedAndBrokenByObserved += 1;
        baselines.noIntervention.decisionsEvaluated += 1;
        baselines.noIntervention.observedBreaks += 1;
        baselines.fullAdversarialWithRepairs.decisionsEvaluated += 1;
        baselines.fullAdversarialWithRepairs.flaggedVulnerable += 1;
        baselines.fullAdversarialWithRepairs.observedBreaks += 1;
        baselines.fullAdversarialWithRepairs.truePositives += 1;
        continue;
      }

      evaluatedDecisions += 1;
      evaluatedWithOpponentPool += 1;
      totalValidDisruptionsTested += stress.testedDisruptions;
      totalOpponentInfeasibleExcluded += stress.opponentInfeasibleDisruptions;

      const observedDisruption = matchObservedDisruption(candidatePlan, target.seriesGameIndex, target);
      const observedBlocked = new Set([...spent, ...target.opponentBans, ...target.opponentPicks]);
      const observedBroke = Boolean(observedDisruption) || candidatePlan.some((id) => spent.has(id));
      const flagged = stress.status === "breaks-after-tested-actions" || stress.status === "already-impossible";

      if (flagged) decisionsFlaggedVulnerable += 1;
      if (observedBroke) decisionsBrokenByObserved += 1;
      if (flagged && observedBroke) flaggedAndBrokenByObserved += 1;

      for (const role of stress.witness?.roles ?? []) {
        roleBreakdownOfBreaks[role] += 1;
      }

      // Baseline 1: No intervention
      baselines.noIntervention.decisionsEvaluated += 1;
      if (observedBroke) baselines.noIntervention.observedBreaks += 1;
      else baselines.noIntervention.survivedObservedAfterAction += 1;

      // Baseline 2: Champion availability counting (>= 5 live champions, ignores roles)
      const liveChamps = new Set(COMPETITIVE_ROLES.flatMap((r) => [...pools.c9[r]]).filter((id) => !observedBlocked.has(id)));
      const availFlag = liveChamps.size < 5;
      baselines.availabilityCountOnly.decisionsEvaluated += 1;
      if (availFlag) baselines.availabilityCountOnly.flaggedVulnerable += 1;
      if (observedBroke) baselines.availabilityCountOnly.observedBreaks += 1;
      if (availFlag && observedBroke) baselines.availabilityCountOnly.truePositives += 1;
      if (availFlag && !observedBroke) baselines.availabilityCountOnly.falsePositives += 1;

      // Baseline 3: Independent role-depth counting (>= 1 live option per role, ignores flex contention)
      const depthFlag = COMPETITIVE_ROLES.some((r) => pools.c9[r].filter((id) => !observedBlocked.has(id)).length === 0);
      baselines.independentRoleDepth.decisionsEvaluated += 1;
      if (depthFlag) baselines.independentRoleDepth.flaggedVulnerable += 1;
      if (observedBroke) baselines.independentRoleDepth.observedBreaks += 1;
      if (depthFlag && observedBroke) baselines.independentRoleDepth.truePositives += 1;
      if (depthFlag && !observedBroke) baselines.independentRoleDepth.falsePositives += 1;

      // Baseline 4: Greedy first-available substitution
      const greedyPlan = greedySubstitute(candidatePlan, pools.c9, observedBlocked);
      const greedyOk = assignRoles(greedyPlan, pools.c9).length === 5 && greedyPlan.every((id) => !observedBlocked.has(id));
      baselines.greedyFirstAvailable.decisionsEvaluated += 1;
      if (observedBroke) baselines.greedyFirstAvailable.observedBreaks += 1;
      if (greedyOk) baselines.greedyFirstAvailable.survivedObservedAfterAction += 1;

      // Baseline 5: Frequency-based substitution
      const freqPlan = frequencySubstitute(candidatePlan, c9PoolInfo, observedBlocked);
      const freqOk = assignRoles(freqPlan, pools.c9).length === 5 && freqPlan.every((id) => !observedBlocked.has(id));
      baselines.frequencySubstitution.decisionsEvaluated += 1;
      if (observedBroke) baselines.frequencySubstitution.observedBreaks += 1;
      if (freqOk) baselines.frequencySubstitution.survivedObservedAfterAction += 1;

      // Baseline 6: Exact matching without adversarial search
      const exactFlag = !evaluatePlanFeasibility(state, pools).feasible;
      baselines.exactMatchNoAdversarial.decisionsEvaluated += 1;
      if (exactFlag) baselines.exactMatchNoAdversarial.flaggedVulnerable += 1;
      if (observedBroke) baselines.exactMatchNoAdversarial.observedBreaks += 1;
      if (exactFlag && observedBroke) baselines.exactMatchNoAdversarial.truePositives += 1;
      if (exactFlag && !observedBroke) baselines.exactMatchNoAdversarial.falsePositives += 1;

      // Baseline 7: Full adversarial verification with matched repairs
      baselines.fullAdversarialWithRepairs.decisionsEvaluated += 1;
      if (flagged) baselines.fullAdversarialWithRepairs.flaggedVulnerable += 1;
      if (observedBroke) baselines.fullAdversarialWithRepairs.observedBreaks += 1;
      if (flagged && observedBroke) baselines.fullAdversarialWithRepairs.truePositives += 1;
      if (flagged && !observedBroke) baselines.fullAdversarialWithRepairs.falsePositives += 1;

      let repairFound = false;
      let repairSurvivedObserved = false;
      let repairRemainingBreaks: number | null = null;
      let repairChangedSelections: number | null = null;
      if (stress.repairs.length > 0) {
        repairFound = true;
        repairsGenerated += 1;
        const bestRepair = stress.repairs[0];
        repairChangedSelections = bestRepair.changedSelections;
        const repairedState = previewRepair(state, bestRepair);
        const reStress = stressTestPlan(repairedState, pools, 1);
        repairRemainingBreaks = reStress.breakingDisruptionCount;
        if (reStress.breakingDisruptionCount > 0) repairsWithRemainingVulnerability += 1;

        if (observedDisruption) {
          const afterObs = classifyDisruption(repairedState, [observedDisruption], pools);
          if (afterObs.outcome === "valid-survives") {
            repairSurvivedObserved = true;
            repairsSurvivingObserved += 1;
            baselines.fullAdversarialWithRepairs.survivedObservedAfterAction += 1;
          }
        } else if (evaluatePlanFeasibility(repairedState, pools).feasible) {
          repairSurvivedObserved = true;
          repairsSurvivingObserved += 1;
          baselines.fullAdversarialWithRepairs.survivedObservedAfterAction += 1;
        }
      } else if (!observedBroke) {
        baselines.fullAdversarialWithRepairs.survivedObservedAfterAction += 1;
      }

      // Track paired bootstrap survival rates (full adversarial vs no-intervention & vs greedy)
      const advSurvived = !observedBroke || repairSurvivedObserved ? 1 : 0;
      const noneSurvived = observedBroke ? 0 : 1;
      const greedySurvived = greedyOk ? 1 : 0;
      const prevNone = seriesVsNone.get(bucket.seriesId) ?? { a: 0, b: 0, total: 0 };
      seriesVsNone.set(bucket.seriesId, { a: prevNone.a + advSurvived, b: prevNone.b + noneSurvived, total: prevNone.total + 1 });
      const prevGreedy = seriesVsGreedy.get(bucket.seriesId) ?? { a: 0, b: 0, total: 0 };
      seriesVsGreedy.set(bucket.seriesId, { a: prevGreedy.a + advSurvived, b: prevGreedy.b + greedySurvived, total: prevGreedy.total + 1 });

      // Select strongest legitimate case using explicit non-identifying criteria:
      // prefer flagged + observed break + repair survives same observed intervention + lowest changedSelections.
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
    evaluatedWithOpponentPool,
    abstainedDecisions,
    coverageRate: eligibleDecisions === 0 ? 0 : evaluatedDecisions / eligibleDecisions,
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
    pairedBootstrap95: seriesVsNone.size >= 8
      ? {
          samples: 800,
          seed: 20261229,
          seriesCount: seriesVsNone.size,
          adversarialVsNoInterventionBreakReduction: seriesBootstrapDiff(seriesVsNone),
          adversarialVsGreedyBreakReduction: seriesBootstrapDiff(seriesVsGreedy),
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
    method: "retrospective-stress-utility-v2-series-closed",
    note: "Uses strictly pre-series observed role pools (endDate(T) < startDate(S)) and never substitutes illustrative pools or target-game picks. Aggregate counts only; not match-win causality.",
    roleEvidenceSummary,
    totalSeries: seriesBuckets.length,
    seriesReachingGame3Plus,
    eligibleLaterGames,
    preSeriesPlanning: runProtocol("pre-series-planning", seriesBuckets, playerGames),
    betweenGameCoaching: runProtocol("between-game-coaching", seriesBuckets, playerGames),
  };
}
