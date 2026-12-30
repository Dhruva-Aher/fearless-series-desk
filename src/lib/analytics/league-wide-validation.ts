import { isValidCalendarDate } from "@/lib/analytics/league-ban-eval";
import type { GridPlayerGameRecord } from "@/lib/grid/players";

export interface LeagueGameTeam {
  teamName: string;
  side: "blue" | "red" | string;
  won: boolean;
  bans: string[];
  picks: string[];
  jungleChampionId: string | null;
  jungleInference?: string;
}

export interface LeagueGameRecord {
  seriesKey: string;
  date: string;
  patch: string;
  gameIndex: number;
  format: string;
  teams: LeagueGameTeam[];
  draftOrderAvailable?: boolean;
}

export interface BootstrapCI {
  mean: number;
  low: number;
  high: number;
  /** Bonferroni-adjusted CI (alpha = 0.05 / 3) for the 3 primary paired depletion comparisons. */
  bonferroniLow?: number;
  bonferroniHigh?: number;
  bonferroniExcludesZero?: boolean;
  seriesCount: number;
  pairCount: number;
  samples: number;
  seed: number;
  /** True iff the 95% cluster-bootstrap CI excludes zero. */
  excludesZero: boolean;
}

export interface DepletionGameRow {
  gameIndex: number;
  opportunities: number;
  seriesCount: number;
  picksInTopK: number;
  totalPicks: number;
  share: number | null;
}

export interface PairedDepletionComparison {
  gameIndex: number;
  seriesCount: number;
  teamSeriesPairs: number;
  meanGame1Share: number | null;
  meanLaterShare: number | null;
  pairedDiff: BootstrapCI | null;
}

export interface DepletionResult {
  topK: number;
  minPriorSeries: number;
  eligibleSeries: number;
  eligibleTeamSeries: number;
  abstainedTeamSeries: number;
  byGameIndex: DepletionGameRow[];
  withinSeriesPairedVsG1: PairedDepletionComparison[];
}

export interface DetectorMetrics {
  opportunities: number;
  positiveOutcomes: number;
  flagged: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  falsePositiveRate: number | null;
}

export interface VulnerabilityResult {
  minPriorSeries: number;
  lateGameOpportunities: number;
  evaluatedOpportunities: number;
  abstainedOpportunities: number;
  coverageRate: number;
  /** True outcome: team picked a jungle champion NOT in its pre-series jungle pool (forced off-comfort). */
  offPoolRate: number;
  /** True outcome: opponent banned or picked >= 1 champion from the team's live pre-series jungle pool. */
  opponentTargetedLivePoolRate: number;
  /** Detector: live pre-series jungle pool size <= 2 entering Game g. */
  jungleDepthLe2VsOffPool: DetectorMetrics;
  /** Detector: live pre-series jungle pool size <= 1 entering Game g. */
  jungleDepthLe1VsOffPool: DetectorMetrics;
  /** Baseline: always flag none. */
  baselineNoneVsOffPool: DetectorMetrics;
  /** Baseline: total remaining team pool <= bottom quartile of evaluated distribution. */
  baselineLowTotalDepthVsOffPool: DetectorMetrics;
  /** Baseline: team's prior jungle pool overlap with league-wide top-5 banned junglers >= 1. */
  baselineLeagueBanOverlapVsOffPool: DetectorMetrics;
}

export interface CounterfactualJungleResult {
  minPriorSeries: number;
  evaluatedOffPoolCrises: number;
  swapsAttempted: number;
  /** STRICT increase: liveAfterSwap.length > livePreSeriesJunglers.length (true pool-size gain). */
  repairedPoolSizeStrictlyIncreased: number;
  /** 1-for-1 swap where pool size stayed equal (g1 freed, another pre-series jungler consumed). */
  repairedPoolSizeUnchangedSwap: number;
  /** Strictly increased unblocked options under exact observed Game g opponent actions (no action invalidated). */
  repairedSurvivedExactObservedGameG: number;
  opponentActionInvalidated: number;
  noAlternativeAvailable: number;
  caveat: string;
}

export interface PlayerVsTeamComfortResult {
  totalPlayerGameRows: number;
  boxScoreRows: number;
  championInferredRows: number;
  unknownRoleRows: number;
  minPriorSeries: number;
  byGameIndex: Array<{
    gameIndex: number;
    playerEligible: number;
    playerTop3Share: number | null;
    teamEligible: number;
    teamTop3Share: number | null;
  }>;
  pairedPlayerVsTeamG3MinusG1: BootstrapCI | null;
}

export interface LeagueWideValidationReport {
  method: "league-wide-series-closed-validation-v1";
  audit: {
    totalGames: number;
    totalSeries: number;
    seriesReachingGame3Plus: number;
    lateGames: { g3: number; g4: number; g5: number; total: number };
    uniqueTeams: number;
    uniquePatches: number;
    completeDrafts: number;
    multiDateSeries: number;
    invalidDateGamesExcluded: number;
    jungleCoverageRate: number;
    note: string;
  };
  evaluationA_championDepletion: {
    primaryTop3Min5: DepletionResult;
    sensitivityTop1Min5: DepletionResult;
    sensitivityTop5Min5: DepletionResult;
    sensitivityTop3Min10: DepletionResult;
    bonferroniAlpha3Comparisons: number;
  };
  evaluationB_jungleVulnerability: {
    primaryMin5: VulnerabilityResult;
    sensitivityMin10: VulnerabilityResult;
  };
  evaluationC_fixedOpponentCounterfactual: {
    primaryMin5: CounterfactualJungleResult;
  };
  evaluationD_playerVsTeamComfort: PlayerVsTeamComfortResult;
}

interface SeriesBucket {
  seriesKey: string;
  startDate: string;
  endDate: string;
  games: LeagueGameRecord[];
}

function buildSeriesBuckets(records: readonly LeagueGameRecord[]): {
  buckets: SeriesBucket[];
  invalidDateGamesExcluded: number;
} {
  const bySeries = new Map<string, SeriesBucket>();
  let invalidDateGamesExcluded = 0;

  for (const game of records) {
    if (!isValidCalendarDate(game.date)) {
      invalidDateGamesExcluded += 1;
      continue;
    }
    const existing = bySeries.get(game.seriesKey);
    if (!existing) {
      bySeries.set(game.seriesKey, {
        seriesKey: game.seriesKey,
        startDate: game.date,
        endDate: game.date,
        games: [game],
      });
    } else {
      if (game.date < existing.startDate) existing.startDate = game.date;
      if (game.date > existing.endDate) existing.endDate = game.date;
      existing.games.push(game);
    }
  }

  const buckets = [...bySeries.values()]
    .map((b) => ({
      ...b,
      games: [...b.games].sort((a, c) => a.gameIndex - c.gameIndex),
    }))
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate)
        || a.endDate.localeCompare(b.endDate)
        || a.seriesKey.localeCompare(b.seriesKey),
    );
  return { buckets, invalidDateGamesExcluded };
}

/**
 * Whole-series cluster bootstrap: resamples series keys with replacement so BOTH teams
 * participating in the same series remain grouped together.
 */
function deterministicSeriesClusterBootstrapCI(
  rows: ReadonlyArray<{ seriesKey: string; value: number }>,
  seed = 20261230,
  samples = 2000,
  bonferroniComparisons = 3,
): BootstrapCI | null {
  const bySeries = new Map<string, { sum: number; count: number }>();
  for (const r of rows) {
    const entry = bySeries.get(r.seriesKey) ?? { sum: 0, count: 0 };
    entry.sum += r.value;
    entry.count += 1;
    bySeries.set(r.seriesKey, entry);
  }
  const clusters = [...bySeries.values()];
  if (clusters.length < 5) return null;

  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const totalSum = clusters.reduce((a, c) => a + c.sum, 0);
  const totalCount = clusters.reduce((a, c) => a + c.count, 0);
  const mean = totalSum / totalCount;

  const bootMeans: number[] = [];
  for (let s = 0; s < samples; s += 1) {
    let bSum = 0;
    let bCount = 0;
    for (let i = 0; i < clusters.length; i += 1) {
      const c = clusters[Math.floor(rand() * clusters.length)];
      bSum += c.sum;
      bCount += c.count;
    }
    bootMeans.push(bSum / bCount);
  }
  bootMeans.sort((a, b) => a - b);
  const low = bootMeans[Math.floor(0.025 * (bootMeans.length - 1))];
  const high = bootMeans[Math.floor(0.975 * (bootMeans.length - 1))];
  const bAlpha = 0.05 / bonferroniComparisons / 2;
  const bonferroniLow = bootMeans[Math.floor(bAlpha * (bootMeans.length - 1))];
  const bonferroniHigh = bootMeans[Math.ceil((1 - bAlpha) * (bootMeans.length - 1))];
  return {
    mean,
    low,
    high,
    bonferroniLow,
    bonferroniHigh,
    bonferroniExcludesZero: bonferroniLow > 0 || bonferroniHigh < 0,
    seriesCount: clusters.length,
    pairCount: totalCount,
    samples,
    seed,
    excludesZero: low > 0 || high < 0,
  };
}

function topKChampions(counts: Map<string, number>, k: number): Set<string> {
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return new Set(sorted.slice(0, k).map(([id]) => id));
}

function computeDetector(
  rows: ReadonlyArray<{ flagged: boolean; positive: boolean }>,
): DetectorMetrics {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const r of rows) {
    if (r.flagged && r.positive) tp += 1;
    else if (r.flagged && !r.positive) fp += 1;
    else if (!r.flagged && r.positive) fn += 1;
    else tn += 1;
  }
  const flagged = tp + fp;
  const positiveOutcomes = tp + fn;
  const negatives = fp + tn;
  const precision = flagged === 0 ? null : tp / flagged;
  const recall = positiveOutcomes === 0 ? null : tp / positiveOutcomes;
  const f1 = precision !== null && recall !== null && precision + recall > 0
    ? (2 * precision * recall) / (precision + recall)
    : null;
  const falsePositiveRate = negatives === 0 ? null : fp / negatives;
  return {
    opportunities: rows.length,
    positiveOutcomes,
    flagged,
    tp,
    fp,
    fn,
    tn,
    precision,
    recall,
    f1,
    falsePositiveRate,
  };
}

interface TeamPriorHistory {
  seriesCount: number;
  pickCounts: Map<string, number>;
  jungleCounts: Map<string, number>;
}

/** Build strictly series-closed prior histories indexed by evaluated series index. */
function buildPriorHistories(
  buckets: readonly SeriesBucket[],
  bucketIndex: number,
): {
  byTeam: Map<string, TeamPriorHistory>;
  leagueJungleBanCounts: Map<string, number>;
} {
  const target = buckets[bucketIndex];
  const byTeam = new Map<string, TeamPriorHistory>();
  const leagueJungleBanCounts = new Map<string, number>();

  for (let i = 0; i < bucketIndex; i += 1) {
    const prior = buckets[i];
    // Strict series-closed chronology: endDate(T) < startDate(S).
    if (prior.endDate >= target.startDate) continue;
    const seenTeamsInSeries = new Set<string>();
    for (const g of prior.games) {
      const jungleInGame = new Set<string>();
      for (const t of g.teams) {
        if (t.jungleChampionId) jungleInGame.add(t.jungleChampionId);
      }
      for (const t of g.teams) {
        let hist = byTeam.get(t.teamName);
        if (!hist) {
          hist = { seriesCount: 0, pickCounts: new Map(), jungleCounts: new Map() };
          byTeam.set(t.teamName, hist);
        }
        if (!seenTeamsInSeries.has(t.teamName)) {
          hist.seriesCount += 1;
          seenTeamsInSeries.add(t.teamName);
        }
        for (const p of t.picks) {
          hist.pickCounts.set(p, (hist.pickCounts.get(p) ?? 0) + 1);
        }
        if (t.jungleChampionId) {
          hist.jungleCounts.set(
            t.jungleChampionId,
            (hist.jungleCounts.get(t.jungleChampionId) ?? 0) + 1,
          );
        }
        for (const b of t.bans) {
          if (jungleInGame.has(b)) {
            leagueJungleBanCounts.set(b, (leagueJungleBanCounts.get(b) ?? 0) + 1);
          }
        }
      }
    }
  }
  return { byTeam, leagueJungleBanCounts };
}

function runDepletion(
  buckets: readonly SeriesBucket[],
  topK: number,
  minPriorSeries: number,
): DepletionResult {
  const byGameMap = new Map<number, { opps: number; seriesSet: Set<string>; hits: number; total: number }>();
  for (let g = 1; g <= 5; g += 1) {
    byGameMap.set(g, { opps: 0, seriesSet: new Set(), hits: 0, total: 0 });
  }
  // Paired diffs per (seriesKey, teamName) for G3-G1, G4-G1, G5-G1.
  const paired: Record<number, Array<{ seriesKey: string; g1: number; gl: number; diff: number }>> = {
    3: [],
    4: [],
    5: [],
  };

  let eligibleTeamSeries = 0;
  let abstainedTeamSeries = 0;
  const eligibleSeriesSet = new Set<string>();

  for (let bi = 0; bi < buckets.length; bi += 1) {
    const bucket = buckets[bi];
    const { byTeam } = buildPriorHistories(buckets, bi);
    const teamNames = new Set(bucket.games.flatMap((g) => g.teams.map((t) => t.teamName)));

    for (const teamName of teamNames) {
      const hist = byTeam.get(teamName);
      if (!hist || hist.seriesCount < minPriorSeries || hist.pickCounts.size === 0) {
        abstainedTeamSeries += 1;
        continue;
      }
      eligibleTeamSeries += 1;
      eligibleSeriesSet.add(bucket.seriesKey);
      const topSet = topKChampions(hist.pickCounts, topK);

      const gameShares = new Map<number, number>();
      for (const g of bucket.games) {
        const team = g.teams.find((t) => t.teamName === teamName);
        if (!team || team.picks.length === 0) continue;
        const hits = team.picks.filter((p) => topSet.has(p)).length;
        const row = byGameMap.get(g.gameIndex);
        if (row) {
          row.opps += 1;
          row.seriesSet.add(bucket.seriesKey);
          row.hits += hits;
          row.total += team.picks.length;
        }
        gameShares.set(g.gameIndex, hits / team.picks.length);
      }

      const g1 = gameShares.get(1);
      if (g1 !== undefined) {
        for (const later of [3, 4, 5]) {
          const gl = gameShares.get(later);
          if (gl !== undefined) {
            paired[later].push({ seriesKey: bucket.seriesKey, g1, gl, diff: gl - g1 });
          }
        }
      }
    }
  }

  return {
    topK,
    minPriorSeries,
    eligibleSeries: eligibleSeriesSet.size,
    eligibleTeamSeries,
    abstainedTeamSeries,
    byGameIndex: [1, 2, 3, 4, 5].map((gameIndex) => {
      const row = byGameMap.get(gameIndex)!;
      return {
        gameIndex,
        opportunities: row.opps,
        seriesCount: row.seriesSet.size,
        picksInTopK: row.hits,
        totalPicks: row.total,
        share: row.total === 0 ? null : row.hits / row.total,
      };
    }),
    withinSeriesPairedVsG1: [3, 4, 5].map((gameIndex) => {
      const pairs = paired[gameIndex];
      const uniqueSeries = new Set(pairs.map((p) => p.seriesKey)).size;
      if (pairs.length === 0) {
        return {
          gameIndex,
          seriesCount: 0,
          teamSeriesPairs: 0,
          meanGame1Share: null,
          meanLaterShare: null,
          pairedDiff: null,
        };
      }
      return {
        gameIndex,
        seriesCount: uniqueSeries,
        teamSeriesPairs: pairs.length,
        meanGame1Share: pairs.reduce((a, b) => a + b.g1, 0) / pairs.length,
        meanLaterShare: pairs.reduce((a, b) => a + b.gl, 0) / pairs.length,
        pairedDiff: deterministicSeriesClusterBootstrapCI(
          pairs.map((p) => ({ seriesKey: p.seriesKey, value: p.diff })),
          20261230 + gameIndex,
          2000,
          3,
        ),
      };
    }),
  };
}

function runJungleVulnerabilityAndCounterfactual(
  buckets: readonly SeriesBucket[],
  minPriorSeries: number,
): {
  vulnerability: VulnerabilityResult;
  counterfactual: CounterfactualJungleResult;
} {
  let lateGameOpportunities = 0;
  let evaluatedOpportunities = 0;
  let abstainedOpportunities = 0;
  let offPoolCount = 0;
  let targetedLivePoolCount = 0;

  const samples: Array<{
    jungleLiveCount: number;
    totalLiveCount: number;
    /** Strictly online (no look-ahead) Q25 threshold computed from prior series only, or null if insufficient history. */
    priorTotalDepthQ25: number | null;
    leagueBanOverlap: boolean;
    offPool: boolean;
  }> = [];
  const priorTotalDepthHistory: Array<{ endDate: string; totalLiveCount: number }> = [];

  let evaluatedOffPoolCrises = 0;
  let swapsAttempted = 0;
  let repairedPoolSizeStrictlyIncreased = 0;
  let repairedPoolSizeUnchangedSwap = 0;
  let repairedSurvivedExactObservedGameG = 0;
  let opponentActionInvalidated = 0;
  let noAlternativeAvailable = 0;

  for (let bi = 0; bi < buckets.length; bi += 1) {
    const bucket = buckets[bi];
    const lateGames = bucket.games.filter((g) => g.gameIndex >= 3);
    if (lateGames.length === 0) continue;

    const { byTeam, leagueJungleBanCounts } = buildPriorHistories(buckets, bi);
    const topLeagueBannedJunglers = topKChampions(leagueJungleBanCounts, 5);

    for (const g of lateGames) {
      const priorGames = bucket.games.filter((pg) => pg.gameIndex < g.gameIndex);
      const spent = new Set(priorGames.flatMap((pg) => pg.teams.flatMap((t) => t.picks)));

      for (const team of g.teams) {
        lateGameOpportunities += 1;
        const opp = g.teams.find((t) => t.teamName !== team.teamName);
        const hist = byTeam.get(team.teamName);
        if (!hist || hist.seriesCount < minPriorSeries || hist.jungleCounts.size === 0 || !team.jungleChampionId || !opp) {
          abstainedOpportunities += 1;
          continue;
        }
        evaluatedOpportunities += 1;

        const livePreSeriesJunglers = [...hist.jungleCounts.keys()].filter((id) => !spent.has(id));
        const livePreSeriesTotal = [...hist.pickCounts.keys()].filter((id) => !spent.has(id));
        const offPool = !hist.jungleCounts.has(team.jungleChampionId);
        const oppActions = new Set([...opp.bans, ...opp.picks]);
        const targetedLive = livePreSeriesJunglers.some((id) => oppActions.has(id));

        if (offPool) offPoolCount += 1;
        if (targetedLive) targetedLivePoolCount += 1;

        // Strictly online Q25 threshold using ONLY completed prior series (endDate < bucket.startDate).
        const eligiblePriorTotals = priorTotalDepthHistory
          .filter((h) => h.endDate < bucket.startDate)
          .map((h) => h.totalLiveCount)
          .sort((a, b) => a - b);
        const priorTotalDepthQ25 = eligiblePriorTotals.length >= 20
          ? eligiblePriorTotals[Math.floor(0.25 * (eligiblePriorTotals.length - 1))]
          : null;

        samples.push({
          jungleLiveCount: livePreSeriesJunglers.length,
          totalLiveCount: livePreSeriesTotal.length,
          priorTotalDepthQ25,
          leagueBanOverlap: livePreSeriesJunglers.some((id) => topLeagueBannedJunglers.has(id)),
          offPool,
        });
        priorTotalDepthHistory.push({ endDate: bucket.endDate, totalLiveCount: livePreSeriesTotal.length });

        // Evaluation C: Fixed-opponent retrospective heuristic for Game 1 jungle swap.
        // Standalone single-role heuristic (not the 5-role production counterfactual solver).
        if (offPool) {
          evaluatedOffPoolCrises += 1;
          const g1 = bucket.games.find((pg) => pg.gameIndex === 1);
          const g1Team = g1?.teams.find((t) => t.teamName === team.teamName);
          const g1Opp = g1?.teams.find((t) => t.teamName !== team.teamName);
          const g1Jungler = g1Team?.jungleChampionId ?? null;
          if (!g1 || !g1Team || !g1Opp || !g1Jungler) {
            noAlternativeAvailable += 1;
            continue;
          }
          // Fearless legality: exclude Game 1 bans AND ALL picks across intervening games 1..g-1 (spent)
          // so swapping G1 never illegally duplicates a pick made in Game 2..g-1.
          const illegalForG1 = new Set([
            ...g1Team.bans,
            ...g1Opp.bans,
            ...spent,
          ]);
          // Strictly pre-series legal alternatives for Game 1 (never seeing Game g!).
          const alternatives = [...hist.jungleCounts.entries()]
            .filter(([id]) => id !== g1Jungler && !illegalForG1.has(id))
            .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));

          if (alternatives.length === 0) {
            noAlternativeAvailable += 1;
            continue;
          }
          swapsAttempted += 1;
          const g1StillInPreSeries = hist.jungleCounts.has(g1Jungler);
          const g1InvalidatesOppPick = opp.picks.includes(g1Jungler);
          const chosenAlt = alternatives[0][0];
          const spentAfterSwap = new Set(spent);
          spentAfterSwap.delete(g1Jungler);
          spentAfterSwap.add(chosenAlt);
          const liveAfterSwap = [...hist.jungleCounts.keys()].filter((id) => !spentAfterSwap.has(id));
          const unblockedBeforeSwap = livePreSeriesJunglers.filter((id) => !oppActions.has(id));
          const unblockedAfterSwap = liveAfterSwap.filter((id) => !oppActions.has(id));

          // Strict pool-size increase ONLY (1-for-1 swaps are counted separately, never as expansions).
          if (liveAfterSwap.length > livePreSeriesJunglers.length) {
            repairedPoolSizeStrictlyIncreased += 1;
          } else if (g1StillInPreSeries && liveAfterSwap.length === livePreSeriesJunglers.length) {
            repairedPoolSizeUnchangedSwap += 1;
          }
          // Distinguish genuine survival against unblocked observed Game g actions from
          // invalidating an observed opponent action.
          const g1BecameUnavailableToOpp = opp.picks.includes(chosenAlt) || opp.bans.includes(chosenAlt);
          if (g1BecameUnavailableToOpp || g1InvalidatesOppPick) {
            opponentActionInvalidated += 1;
          } else if (unblockedAfterSwap.length > unblockedBeforeSwap.length) {
            repairedSurvivedExactObservedGameG += 1;
          }
        }
      }
    }
  }

  const onlineQ25Samples = samples.filter((s) => s.priorTotalDepthQ25 !== null);

  return {
    vulnerability: {
      minPriorSeries,
      lateGameOpportunities,
      evaluatedOpportunities,
      abstainedOpportunities,
      coverageRate: lateGameOpportunities === 0 ? 0 : evaluatedOpportunities / lateGameOpportunities,
      offPoolRate: evaluatedOpportunities === 0 ? 0 : offPoolCount / evaluatedOpportunities,
      opponentTargetedLivePoolRate: evaluatedOpportunities === 0 ? 0 : targetedLivePoolCount / evaluatedOpportunities,
      jungleDepthLe2VsOffPool: computeDetector(samples.map((s) => ({ flagged: s.jungleLiveCount <= 2, positive: s.offPool }))),
      jungleDepthLe1VsOffPool: computeDetector(samples.map((s) => ({ flagged: s.jungleLiveCount <= 1, positive: s.offPool }))),
      baselineNoneVsOffPool: computeDetector(samples.map((s) => ({ flagged: false, positive: s.offPool }))),
      baselineLowTotalDepthVsOffPool: computeDetector(
        onlineQ25Samples.map((s) => ({ flagged: s.totalLiveCount <= s.priorTotalDepthQ25!, positive: s.offPool })),
      ),
      baselineLeagueBanOverlapVsOffPool: computeDetector(samples.map((s) => ({ flagged: s.leagueBanOverlap, positive: s.offPool }))),
    },
    counterfactual: {
      minPriorSeries,
      evaluatedOffPoolCrises,
      swapsAttempted,
      repairedPoolSizeStrictlyIncreased,
      repairedPoolSizeUnchangedSwap,
      repairedSurvivedExactObservedGameG,
      opponentActionInvalidated,
      noAlternativeAvailable,
      caveat: "Standalone single-role fixed-opponent retrospective heuristic (NOT the 5-role production counterfactual solver). Excludes all intervening-game picks for Fearless legality. Does NOT assume opponents behave identically or prove match-win causality.",
    },
  };
}

function runPlayerVsTeamComfort(
  playerGames: readonly GridPlayerGameRecord[],
  minPriorSeries: number,
): PlayerVsTeamComfortResult {
  const bySeries = new Map<string, { startDate: string; endDate: string; rows: GridPlayerGameRecord[] }>();
  for (const row of playerGames) {
    if (!isValidCalendarDate(row.date)) continue;
    const existing = bySeries.get(row.seriesId) ?? { startDate: row.date, endDate: row.date, rows: [] };
    if (row.date < existing.startDate) existing.startDate = row.date;
    if (row.date > existing.endDate) existing.endDate = row.date;
    existing.rows.push(row);
    bySeries.set(row.seriesId, existing);
  }
  const ordered = [...bySeries.entries()]
    .sort((a, b) => a[1].startDate.localeCompare(b[1].startDate) || a[0].localeCompare(b[0]));

  const byGame = new Map<number, { pElig: number; pHits: number; tElig: number; tHits: number }>();
  for (let g = 1; g <= 5; g += 1) byGame.set(g, { pElig: 0, pHits: 0, tElig: 0, tHits: 0 });
  const pairedG3MinusG1: Array<{ seriesKey: string; value: number }> = [];

  for (let si = 0; si < ordered.length; si += 1) {
    const [targetSeriesId, target] = ordered[si];
    const playerCounts = new Map<string, Map<string, number>>();
    const playerSeries = new Map<string, Set<string>>();
    const teamCounts = new Map<string, number>();
    const teamSeries = new Set<string>();

    for (let pi = 0; pi < si; pi += 1) {
      const [pid, prior] = ordered[pi];
      if (prior.endDate >= target.startDate) continue;
      for (const row of prior.rows) {
        if (row.team !== "c9") continue;
        teamSeries.add(pid);
        teamCounts.set(row.championId, (teamCounts.get(row.championId) ?? 0) + 1);
        let ps = playerSeries.get(row.playerId);
        if (!ps) { ps = new Set(); playerSeries.set(row.playerId, ps); }
        ps.add(pid);
        let pc = playerCounts.get(row.playerId);
        if (!pc) { pc = new Map(); playerCounts.set(row.playerId, pc); }
        pc.set(row.championId, (pc.get(row.championId) ?? 0) + 1);
      }
    }

    const teamOk = teamSeries.size >= minPriorSeries;
    const teamTop3 = topKChampions(teamCounts, 3);
    const diffByGame = new Map<number, number[]>();

    for (const row of target.rows) {
      if (row.team !== "c9") continue;
      const gRow = byGame.get(row.gameIndex);
      if (!gRow) continue;
      const pOk = (playerSeries.get(row.playerId)?.size ?? 0) >= minPriorSeries;
      if (pOk) {
        gRow.pElig += 1;
        const pHit = topKChampions(playerCounts.get(row.playerId) ?? new Map(), 3).has(row.championId) ? 1 : 0;
        gRow.pHits += pHit;
        if (teamOk) {
          const tHit = teamTop3.has(row.championId) ? 1 : 0;
          const arr = diffByGame.get(row.gameIndex) ?? [];
          arr.push(pHit - tHit);
          diffByGame.set(row.gameIndex, arr);
        }
      }
      if (teamOk) {
        gRow.tElig += 1;
        if (teamTop3.has(row.championId)) gRow.tHits += 1;
      }
    }

    const g1Diffs = diffByGame.get(1);
    const g3Diffs = diffByGame.get(3);
    if (g1Diffs?.length && g3Diffs?.length) {
      const m1 = g1Diffs.reduce((a, b) => a + b, 0) / g1Diffs.length;
      const m3 = g3Diffs.reduce((a, b) => a + b, 0) / g3Diffs.length;
      pairedG3MinusG1.push({ seriesKey: targetSeriesId, value: m3 - m1 });
    }
  }

  return {
    totalPlayerGameRows: playerGames.length,
    boxScoreRows: playerGames.filter((r) => r.roleSource === "box-score").length,
    championInferredRows: playerGames.filter((r) => r.roleSource === "champion-inferred").length,
    unknownRoleRows: playerGames.filter((r) => r.role === null || r.roleSource === "unknown").length,
    minPriorSeries,
    byGameIndex: [1, 2, 3, 4, 5].map((gameIndex) => {
      const r = byGame.get(gameIndex)!;
      return {
        gameIndex,
        playerEligible: r.pElig,
        playerTop3Share: r.pElig === 0 ? null : r.pHits / r.pElig,
        teamEligible: r.tElig,
        teamTop3Share: r.tElig === 0 ? null : r.tHits / r.tElig,
      };
    }),
    pairedPlayerVsTeamG3MinusG1: deterministicSeriesClusterBootstrapCI(pairedG3MinusG1, 20261235, 2000, 1),
  };
}

export function runLeagueWideValidation(
  leagueGames: readonly LeagueGameRecord[],
  c9PlayerGames: readonly GridPlayerGameRecord[],
): LeagueWideValidationReport {
  const { buckets, invalidDateGamesExcluded } = buildSeriesBuckets(leagueGames);
  const teams = new Set<string>();
  const patches = new Set<string>();
  let completeDrafts = 0;
  let multiDateSeries = 0;
  let totalTeamGames = 0;
  let withJungle = 0;
  let g3 = 0;
  let g4 = 0;
  let g5 = 0;

  for (const b of buckets) {
    if (b.startDate !== b.endDate) multiDateSeries += 1;
    for (const g of b.games) {
      patches.add(g.patch);
      if (g.draftOrderAvailable) completeDrafts += 1;
      if (g.gameIndex === 3) g3 += 1;
      if (g.gameIndex === 4) g4 += 1;
      if (g.gameIndex === 5) g5 += 1;
      for (const t of g.teams) {
        totalTeamGames += 1;
        teams.add(t.teamName);
        if (t.jungleChampionId) withJungle += 1;
      }
    }
  }

  const evalB5 = runJungleVulnerabilityAndCounterfactual(buckets, 5);
  const evalB10 = runJungleVulnerabilityAndCounterfactual(buckets, 10);

  return {
    method: "league-wide-series-closed-validation-v1",
    audit: {
      totalGames: buckets.reduce((sum, b) => sum + b.games.length, 0),
      totalSeries: buckets.length,
      seriesReachingGame3Plus: buckets.filter((b) => b.games.length >= 3).length,
      lateGames: { g3, g4, g5, total: g3 + g4 + g5 },
      uniqueTeams: teams.size,
      uniquePatches: patches.size,
      completeDrafts,
      multiDateSeries,
      invalidDateGamesExcluded,
      jungleCoverageRate: totalTeamGames === 0 ? 0 : withJungle / totalTeamGames,
      note: "Jungle role is 100% box-score inferred (neutral-minion-gap). Top/mid/bot/support are NOT fabricated in league-games.json. All evaluations enforce strict endDate(T) < startDate(S).",
    },
    evaluationA_championDepletion: {
      primaryTop3Min5: runDepletion(buckets, 3, 5),
      sensitivityTop1Min5: runDepletion(buckets, 1, 5),
      sensitivityTop5Min5: runDepletion(buckets, 5, 5),
      sensitivityTop3Min10: runDepletion(buckets, 3, 10),
      bonferroniAlpha3Comparisons: 0.05 / 3,
    },
    evaluationB_jungleVulnerability: {
      primaryMin5: evalB5.vulnerability,
      sensitivityMin10: evalB10.vulnerability,
    },
    evaluationC_fixedOpponentCounterfactual: {
      primaryMin5: evalB5.counterfactual,
    },
    evaluationD_playerVsTeamComfort: runPlayerVsTeamComfort(c9PlayerGames, 5),
  };
}
