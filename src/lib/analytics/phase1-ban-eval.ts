import { isValidCalendarDate } from "@/lib/analytics/league-ban-eval";

export interface RawLeagueAction {
  order: number;
  type: "ban" | "pick" | string;
  teamName: string;
  championId: string;
}

export interface RawLeagueTeam {
  teamName: string;
  side: "blue" | "red" | string;
  won: boolean;
  bans: string[];
  picks: string[];
  jungleChampionId?: string | null;
}

export interface RawLeagueGame {
  seriesKey: string;
  date: string;
  patch: string;
  gameIndex: number;
  format: string;
  teams: RawLeagueTeam[];
  actions?: RawLeagueAction[];
  draftOrderAvailable?: boolean;
}

export interface ClusterCI {
  mean: number;
  low: number;
  high: number;
  seriesCount: number;
  teamGames: number;
  samples: number;
  seed: number;
}

export interface Phase1ModelMetrics {
  name: string;
  teamGames: number;
  seriesCount: number;
  totalBans: number;
  /** Fraction of actual 3 phase-one bans captured in Top-K predictions. */
  top1Coverage: number;
  top3Coverage: number;
  top5Coverage: number;
  precisionAt1: number;
  precisionAt3: number;
  precisionAt5: number;
  mrr: number;
  brier: number;
  byGameIndex: Record<number, { teamGames: number; top5Coverage: number }>;
  bySide: Record<string, { teamGames: number; top5Coverage: number }>;
  top5CI: ClusterCI | null;
}

export interface Phase1BanEvalReport {
  method: "phase1-ban-eval-strict-chronological-v1";
  trainSplit: { year: string; games: number; series: number };
  evalSplit: { year: string; games: number; series: number; teamGames: number; phase1Bans: number };
  candidateUniverseNote: string;
  models: {
    sameSeriesBanSheet: Phase1ModelMetrics;
    historicalOppBanFreq: Phase1ModelMetrics;
    recentMeta30d: Phase1ModelMetrics;
    recencyWeightedOpp: Phase1ModelMetrics;
    logisticRegression2025: Phase1ModelMetrics;
    chronologicalEnsemble: Phase1ModelMetrics;
  };
  pairedDiffVsBanSheetTop5: ClusterCI | null;
  pairedDiffVsOppFreqTop5: ClusterCI | null;
  pairedDiffVsMeta30dTop5: ClusterCI | null;
  /** Games 2-5 subset (team-games with same-series history), closest cohort to Fearless Forecast. */
  games2to5Summary: {
    teamGames: number;
    seriesCount: number;
    banSheetTop5: number;
    ensembleTop5: number;
    pairedDiffTop5: ClusterCI | null;
  };
  logisticWeights: number[];
  featureNames: string[];
}

const FEATURE_NAMES = [
  "bias",
  "sameSeriesOppBanned",
  "sameSeriesOppPhase1Banned",
  "oppBanRate",
  "oppBanRateSameSide",
  "oppRecencyBanRate",
  "meta7dRate",
  "meta14dRate",
  "meta30dRate",
  "metaAllPriorRate",
  "patchMetaRate",
  "targetPickRate",
  "targetRecencyPickRate",
  "targetInTop3",
  "targetInTop5",
  "isBlue",
  "gameIndexNorm",
  "oppBanLogCount",
  "targetPickLogCount",
];

function dateToDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function sigmoid(z: number): number {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

function clusterBootstrapCI(
  rows: ReadonlyArray<{ seriesKey: string; value: number }>,
  seed = 20261230,
  samples = 2000,
): ClusterCI | null {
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
  return {
    mean: totalSum / totalCount,
    low: bootMeans[Math.floor(0.025 * (bootMeans.length - 1))],
    high: bootMeans[Math.floor(0.975 * (bootMeans.length - 1))],
    seriesCount: clusters.length,
    teamGames: totalCount,
    samples,
    seed,
  };
}

interface ParsedGame {
  seriesKey: string;
  date: string;
  day: number;
  year: string;
  patch: string;
  gameIndex: number;
  teams: Array<{
    teamName: string;
    oppName: string;
    side: "blue" | "red";
    phase1Bans: string[];
    allBans: string[];
    picks: string[];
  }>;
}

interface SeriesGroup {
  seriesKey: string;
  startDate: string;
  endDate: string;
  startDay: number;
  year: string;
  games: ParsedGame[];
}

function extractPhase1Bans(game: RawLeagueGame): Map<string, string[]> | null {
  if (!game.draftOrderAvailable || !Array.isArray(game.actions)) return null;
  const first6 = game.actions.filter((a) => a.order <= 6 && a.type === "ban");
  const byTeam = new Map<string, string[]>();
  for (const a of first6) {
    const arr = byTeam.get(a.teamName) ?? [];
    arr.push(a.championId);
    byTeam.set(a.teamName, arr);
  }
  if (byTeam.size !== 2) return null;
  for (const arr of byTeam.values()) {
    if (arr.length !== 3) return null;
  }
  return byTeam;
}

function parseSeriesGroups(records: readonly RawLeagueGame[]): SeriesGroup[] {
  const bySeries = new Map<string, SeriesGroup>();
  for (const g of records) {
    if (!isValidCalendarDate(g.date)) continue;
    const p1 = extractPhase1Bans(g);
    if (!p1 || g.teams.length !== 2) continue;
    const [t0, t1] = g.teams;
    const b0 = p1.get(t0.teamName);
    const b1 = p1.get(t1.teamName);
    if (!b0 || !b1) continue;

    const parsed: ParsedGame = {
      seriesKey: g.seriesKey,
      date: g.date,
      day: dateToDay(g.date),
      year: g.date.slice(0, 4),
      patch: g.patch,
      gameIndex: g.gameIndex,
      teams: [
        {
          teamName: t0.teamName,
          oppName: t1.teamName,
          side: t0.side === "blue" ? "blue" : "red",
          phase1Bans: b0,
          allBans: t0.bans,
          picks: t0.picks,
        },
        {
          teamName: t1.teamName,
          oppName: t0.teamName,
          side: t1.side === "blue" ? "blue" : "red",
          phase1Bans: b1,
          allBans: t1.bans,
          picks: t1.picks,
        },
      ],
    };

    const existing = bySeries.get(g.seriesKey);
    if (!existing) {
      bySeries.set(g.seriesKey, {
        seriesKey: g.seriesKey,
        startDate: g.date,
        endDate: g.date,
        startDay: parsed.day,
        year: parsed.year,
        games: [parsed],
      });
    } else {
      if (g.date < existing.startDate) {
        existing.startDate = g.date;
        existing.startDay = parsed.day;
        existing.year = parsed.year;
      }
      if (g.date > existing.endDate) existing.endDate = g.date;
      existing.games.push(parsed);
    }
  }
  return [...bySeries.values()]
    .map((s) => ({ ...s, games: s.games.sort((a, b) => a.gameIndex - b.gameIndex) }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.seriesKey.localeCompare(b.seriesKey));
}

interface RollingStats {
  totalGames: number;
  globalP1BanCounts: Map<string, number>;
  recentP1Events: Array<{ day: number; champ: string; patch: string }>;
  patchGames: Map<string, number>;
  patchP1BanCounts: Map<string, Map<string, number>>;
  teamGames: Map<string, number>;
  teamSideGames: Map<string, number>;
  teamP1BanCounts: Map<string, Map<string, number>>;
  teamSideP1BanCounts: Map<string, Map<string, number>>;
  teamP1BanDecay: Map<string, Map<string, { w: number; lastDay: number }>>;
  teamPickCounts: Map<string, Map<string, number>>;
  teamPickDecay: Map<string, Map<string, { w: number; lastDay: number }>>;
  universe: Set<string>;
}

function createRollingStats(): RollingStats {
  return {
    totalGames: 0,
    globalP1BanCounts: new Map(),
    recentP1Events: [],
    patchGames: new Map(),
    patchP1BanCounts: new Map(),
    teamGames: new Map(),
    teamSideGames: new Map(),
    teamP1BanCounts: new Map(),
    teamSideP1BanCounts: new Map(),
    teamP1BanDecay: new Map(),
    teamPickCounts: new Map(),
    teamPickDecay: new Map(),
    universe: new Set(),
  };
}

function incMap(map: Map<string, number>, key: string, delta = 1) {
  map.set(key, (map.get(key) ?? 0) + delta);
}

function incNested(map: Map<string, Map<string, number>>, outer: string, inner: string) {
  let sub = map.get(outer);
  if (!sub) {
    sub = new Map();
    map.set(outer, sub);
  }
  sub.set(inner, (sub.get(inner) ?? 0) + 1);
}

function incDecay(
  map: Map<string, Map<string, { w: number; lastDay: number }>>,
  outer: string,
  inner: string,
  day: number,
  halfLifeDays = 30,
) {
  let sub = map.get(outer);
  if (!sub) {
    sub = new Map();
    map.set(outer, sub);
  }
  const prev = sub.get(inner);
  if (!prev) {
    sub.set(inner, { w: 1, lastDay: day });
  } else {
    const dt = Math.max(0, day - prev.lastDay);
    sub.set(inner, { w: prev.w * Math.pow(0.5, dt / halfLifeDays) + 1, lastDay: day });
  }
}

function getDecay(
  map: Map<string, Map<string, { w: number; lastDay: number }>>,
  outer: string,
  inner: string,
  currentDay: number,
  halfLifeDays = 30,
): number {
  const prev = map.get(outer)?.get(inner);
  if (!prev) return 0;
  const dt = Math.max(0, currentDay - prev.lastDay);
  return prev.w * Math.pow(0.5, dt / halfLifeDays);
}

function ingestSeries(stats: RollingStats, series: SeriesGroup) {
  for (const g of series.games) {
    stats.totalGames += 1;
    incMap(stats.patchGames, g.patch);
    for (const t of g.teams) {
      incMap(stats.teamGames, t.teamName);
      incMap(stats.teamSideGames, `${t.teamName}|${t.side}`);
      for (const b of t.phase1Bans) {
        stats.universe.add(b);
        incMap(stats.globalP1BanCounts, b);
        stats.recentP1Events.push({ day: g.day, champ: b, patch: g.patch });
        incNested(stats.patchP1BanCounts, g.patch, b);
        incNested(stats.teamP1BanCounts, t.teamName, b);
        incNested(stats.teamSideP1BanCounts, `${t.teamName}|${t.side}`, b);
        incDecay(stats.teamP1BanDecay, t.teamName, b, g.day);
      }
      for (const p of t.picks) {
        stats.universe.add(p);
        incNested(stats.teamPickCounts, t.teamName, p);
        incDecay(stats.teamPickDecay, t.teamName, p, g.day);
      }
    }
  }
}

interface FeatureRow {
  features: number[];
  label: number;
}

function buildMetaWindows(stats: RollingStats, currentDay: number) {
  const c7 = new Map<string, number>();
  const c14 = new Map<string, number>();
  const c30 = new Map<string, number>();
  let g7 = 0;
  let g14 = 0;
  let g30 = 0;
  // Prune old events > 35 days only logically during scan (small array: ~10k total max).
  for (let i = stats.recentP1Events.length - 1; i >= 0; i -= 1) {
    const ev = stats.recentP1Events[i];
    const age = currentDay - ev.day;
    if (age < 0) continue;
    if (age > 30) break;
    incMap(c30, ev.champ);
    g30 += 1;
    if (age <= 14) {
      incMap(c14, ev.champ);
      g14 += 1;
    }
    if (age <= 7) {
      incMap(c7, ev.champ);
      g7 += 1;
    }
  }
  return {
    c7,
    c14,
    c30,
    n7: Math.max(1, g7 / 3),
    n14: Math.max(1, g14 / 3),
    n30: Math.max(1, g30 / 3),
  };
}

function topNSet(map: Map<string, number> | undefined, n: number): Set<string> {
  if (!map || map.size === 0) return new Set();
  return new Set(
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, n)
      .map(([id]) => id),
  );
}

function makeFeatures(
  champ: string,
  stats: RollingStats,
  meta: ReturnType<typeof buildMetaWindows>,
  teamName: string,
  oppName: string,
  side: "blue" | "red",
  patch: string,
  gameIndex: number,
  currentDay: number,
  sameSeriesOppAllBans: ReadonlySet<string>,
  sameSeriesOppP1Bans: ReadonlySet<string>,
  targetTop3: ReadonlySet<string>,
  targetTop5: ReadonlySet<string>,
): number[] {
  const oppN = stats.teamGames.get(teamName) ?? 0;
  const oppSideN = stats.teamSideGames.get(`${teamName}|${side}`) ?? 0;
  const oppBanC = stats.teamP1BanCounts.get(teamName)?.get(champ) ?? 0;
  const oppSideBanC = stats.teamSideP1BanCounts.get(`${teamName}|${side}`)?.get(champ) ?? 0;
  const oppDecayC = getDecay(stats.teamP1BanDecay, teamName, champ, currentDay);
  const patchN = stats.patchGames.get(patch) ?? 0;
  const patchBanC = stats.patchP1BanCounts.get(patch)?.get(champ) ?? 0;
  const targetN = stats.teamGames.get(oppName) ?? 0;
  const targetPickC = stats.teamPickCounts.get(oppName)?.get(champ) ?? 0;
  const targetDecayC = getDecay(stats.teamPickDecay, oppName, champ, currentDay);
  const globalN = Math.max(1, stats.totalGames * 2);
  const globalC = stats.globalP1BanCounts.get(champ) ?? 0;

  return [
    1,
    sameSeriesOppAllBans.has(champ) ? 1 : 0,
    sameSeriesOppP1Bans.has(champ) ? 1 : 0,
    oppBanC / (oppN + 4),
    oppSideBanC / (oppSideN + 4),
    oppDecayC / (oppN * 0.6 + 3),
    (meta.c7.get(champ) ?? 0) / (meta.n7 + 4),
    (meta.c14.get(champ) ?? 0) / (meta.n14 + 4),
    (meta.c30.get(champ) ?? 0) / (meta.n30 + 4),
    globalC / globalN,
    patchBanC / (patchN * 2 + 4),
    targetPickC / (targetN + 4),
    targetDecayC / (targetN * 0.6 + 3),
    targetTop3.has(champ) ? 1 : 0,
    targetTop5.has(champ) ? 1 : 0,
    side === "blue" ? 1 : 0,
    (gameIndex - 1) / 4,
    Math.log1p(oppBanC),
    Math.log1p(targetPickC),
  ];
}

function trainLogisticRegression(rows: readonly FeatureRow[], epochs = 8, lr = 0.08, l2 = 0.002): number[] {
  const dim = FEATURE_NAMES.length;
  const w = new Array<number>(dim).fill(0);
  w[0] = -3.6; // base prior ~ 3 / 110 candidates
  // Deterministic class-balanced SGD with L2 regularization.
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const stepLr = lr / (1 + epoch * 0.25);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      let z = 0;
      for (let j = 0; j < dim; j += 1) z += w[j] * row.features[j];
      const err = sigmoid(z) - row.label;
      for (let j = 0; j < dim; j += 1) {
        const reg = j === 0 ? 0 : l2 * w[j];
        w[j] -= stepLr * (err * row.features[j] + reg);
      }
    }
  }
  return w;
}

function scoreLinear(w: readonly number[], features: readonly number[]): number {
  let z = 0;
  for (let j = 0; j < w.length; j += 1) z += w[j] * features[j];
  return sigmoid(z);
}

function makeMetricsAccumulator(name: string) {
  const rows: Array<{
    seriesKey: string;
    gameIndex: number;
    hasPriorSeriesGame: boolean;
    side: string;
    cov1: number;
    cov3: number;
    cov5: number;
    rr: number;
    brierSum: number;
    brierCount: number;
  }> = [];

  return {
    record(
      seriesKey: string,
      gameIndex: number,
      hasPriorSeriesGame: boolean,
      side: string,
      ranked: readonly string[],
      probs: ReadonlyMap<string, number>,
      actual: ReadonlySet<string>,
    ) {
      let h1 = 0;
      let h3 = 0;
      let h5 = 0;
      let firstRank = 0;
      for (let i = 0; i < ranked.length; i += 1) {
        if (!actual.has(ranked[i])) continue;
        if (firstRank === 0) firstRank = i + 1;
        if (i < 1) h1 += 1;
        if (i < 3) h3 += 1;
        if (i < 5) h5 += 1;
      }
      let bSum = 0;
      let bCnt = 0;
      for (const [id, p] of probs.entries()) {
        const y = actual.has(id) ? 1 : 0;
        bSum += (p - y) * (p - y);
        bCnt += 1;
      }
      rows.push({
        seriesKey,
        gameIndex,
        hasPriorSeriesGame,
        side,
        cov1: h1 / actual.size,
        cov3: h3 / actual.size,
        cov5: h5 / actual.size,
        rr: firstRank > 0 ? 1 / firstRank : 0,
        brierSum: bSum,
        brierCount: bCnt,
      });
    },
    getTop5Rows() {
      return rows.map((r) => ({
        seriesKey: r.seriesKey,
        gameIndex: r.gameIndex,
        hasPriorSeriesGame: r.hasPriorSeriesGame,
        value: r.cov5,
      }));
    },
    finalize(): Phase1ModelMetrics {
      const n = Math.max(1, rows.length);
      const uniqueSeries = new Set(rows.map((r) => r.seriesKey)).size;
      const byGame: Record<number, { sum: number; count: number }> = {};
      const bySide: Record<string, { sum: number; count: number }> = {};
      let bSum = 0;
      let bCnt = 0;
      for (const r of rows) {
        byGame[r.gameIndex] = byGame[r.gameIndex] ?? { sum: 0, count: 0 };
        byGame[r.gameIndex].sum += r.cov5;
        byGame[r.gameIndex].count += 1;
        bySide[r.side] = bySide[r.side] ?? { sum: 0, count: 0 };
        bySide[r.side].sum += r.cov5;
        bySide[r.side].count += 1;
        bSum += r.brierSum;
        bCnt += r.brierCount;
      }
      const cov1 = rows.reduce((a, r) => a + r.cov1, 0) / n;
      const cov3 = rows.reduce((a, r) => a + r.cov3, 0) / n;
      const cov5 = rows.reduce((a, r) => a + r.cov5, 0) / n;
      return {
        name,
        teamGames: rows.length,
        seriesCount: uniqueSeries,
        totalBans: rows.length * 3,
        top1Coverage: cov1,
        top3Coverage: cov3,
        top5Coverage: cov5,
        precisionAt1: cov1 * 3,
        precisionAt3: cov3,
        precisionAt5: (cov5 * 3) / 5,
        mrr: rows.reduce((a, r) => a + r.rr, 0) / n,
        brier: bCnt === 0 ? 0 : bSum / bCnt,
        byGameIndex: Object.fromEntries(
          Object.entries(byGame).map(([k, v]) => [Number(k), { teamGames: v.count, top5Coverage: v.sum / v.count }]),
        ),
        bySide: Object.fromEntries(
          Object.entries(bySide).map(([k, v]) => [k, { teamGames: v.count, top5Coverage: v.sum / v.count }]),
        ),
        top5CI: clusterBootstrapCI(rows.map((r) => ({ seriesKey: r.seriesKey, value: r.cov5 }))),
      };
    },
  };
}

function rankByScore(scores: Map<string, number>): string[] {
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}

/**
 * Strictly chronological Phase-One Opponent Ban Prediction Benchmark:
 * - Trains logistic regression strictly on 2025 series (endDate(T) < startDate(S)).
 * - Evaluates all 6 models on held-out 2026 series using only strictly earlier history.
 */
export function runPhase1BanEval(records: readonly RawLeagueGame[]): Phase1BanEvalReport {
  const groups = parseSeriesGroups(records);
  const trainGroups = groups.filter((s) => s.year === "2025");
  const evalGroups = groups.filter((s) => s.year === "2026");

  // 1) Build 2025 training rows strictly online (series-closed).
  const stats = createRollingStats();
  const trainRows: FeatureRow[] = [];
  let pendingQueue: SeriesGroup[] = [];
  let rngState = 20261230 >>> 0;
  const rand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 0x100000000;
  };

  const flushBefore = (startDate: string) => {
    const keep: SeriesGroup[] = [];
    for (const s of pendingQueue) {
      if (s.endDate < startDate) ingestSeries(stats, s);
      else keep.push(s);
    }
    pendingQueue = keep;
  };

  for (const series of trainGroups) {
    flushBefore(series.startDate);
    if (stats.totalGames >= 40 && stats.universe.size >= 30) {
      const meta = buildMetaWindows(stats, series.startDay);
      const universeArr = [...stats.universe];
      for (const g of series.games) {
        const priorGames = series.games.filter((pg) => pg.gameIndex < g.gameIndex);
        const spent = new Set(priorGames.flatMap((pg) => pg.teams.flatMap((t) => t.picks)));
        for (const t of g.teams) {
          const sameAll = new Set(priorGames.flatMap((pg) => pg.teams.find((x) => x.teamName === t.teamName)?.allBans ?? []));
          const sameP1 = new Set(priorGames.flatMap((pg) => pg.teams.find((x) => x.teamName === t.teamName)?.phase1Bans ?? []));
          const tTop3 = topNSet(stats.teamPickCounts.get(t.oppName), 3);
          const tTop5 = topNSet(stats.teamPickCounts.get(t.oppName), 5);
          const actual = new Set(t.phase1Bans);
          // All 3 positives + 21 sampled negatives per team-game (7:1 ratio, deterministic).
          for (const pos of actual) {
            if (spent.has(pos)) continue;
            trainRows.push({
              features: makeFeatures(pos, stats, meta, t.teamName, t.oppName, t.side, g.patch, g.gameIndex, g.day, sameAll, sameP1, tTop3, tTop5),
              label: 1,
            });
          }
          let negAdded = 0;
          let tries = 0;
          while (negAdded < 21 && tries < 80) {
            tries += 1;
            const cand = universeArr[Math.floor(rand() * universeArr.length)];
            if (actual.has(cand) || spent.has(cand)) continue;
            trainRows.push({
              features: makeFeatures(cand, stats, meta, t.teamName, t.oppName, t.side, g.patch, g.gameIndex, g.day, sameAll, sameP1, tTop3, tTop5),
              label: 0,
            });
            negAdded += 1;
          }
        }
      }
    }
    pendingQueue.push(series);
  }

  const weights = trainLogisticRegression(trainRows);

  // 2) Evaluate on ALL 2026 held-out series (flushing all completed 2025 series first, strictly online).
  const accSheet = makeMetricsAccumulator("sameSeriesBanSheet");
  const accOpp = makeMetricsAccumulator("historicalOppBanFreq");
  const accMeta30 = makeMetricsAccumulator("recentMeta30d");
  const accRecency = makeMetricsAccumulator("recencyWeightedOpp");
  const accLogReg = makeMetricsAccumulator("logisticRegression2025");
  const accEns = makeMetricsAccumulator("chronologicalEnsemble");

  let evalGamesCount = 0;
  for (const series of evalGroups) {
    flushBefore(series.startDate);
    const meta = buildMetaWindows(stats, series.startDay);
    const candidatesAll = [...stats.universe];

    for (const g of series.games) {
      evalGamesCount += 1;
      const priorGames = series.games.filter((pg) => pg.gameIndex < g.gameIndex);
      const spent = new Set(priorGames.flatMap((pg) => pg.teams.flatMap((t) => t.picks)));
      const legalCands = candidatesAll.filter((c) => !spent.has(c));

      for (const t of g.teams) {
        const sameAll = new Set(priorGames.flatMap((pg) => pg.teams.find((x) => x.teamName === t.teamName)?.allBans ?? []));
        const sameP1 = new Set(priorGames.flatMap((pg) => pg.teams.find((x) => x.teamName === t.teamName)?.phase1Bans ?? []));
        const tTop3 = topNSet(stats.teamPickCounts.get(t.oppName), 3);
        const tTop5 = topNSet(stats.teamPickCounts.get(t.oppName), 5);
        const actual = new Set(t.phase1Bans);

        // Keep UNCLAMPED ranking scores separate from Brier probabilities so ties are never collapsed to 0.99!
        const sSheetRank = new Map<string, number>();
        const sOppRank = new Map<string, number>();
        const sMeta30Rank = new Map<string, number>();
        const sRecencyRank = new Map<string, number>();
        const sLogRegRank = new Map<string, number>();
        const sEnsRank = new Map<string, number>();

        const sSheetProb = new Map<string, number>();
        const sOppProb = new Map<string, number>();
        const sMeta30Prob = new Map<string, number>();
        const sRecencyProb = new Map<string, number>();
        const sLogRegProb = new Map<string, number>();
        const sEnsProb = new Map<string, number>();

        const oppN = stats.teamGames.get(t.teamName) ?? 0;

        for (const c of legalCands) {
          const feats = makeFeatures(c, stats, meta, t.teamName, t.oppName, t.side, g.patch, g.gameIndex, g.day, sameAll, sameP1, tTop3, tTop5);
          const meta30p = feats[8];
          const oppRate = feats[3];
          const oppRec = feats[5];
          const targetPick = feats[11];
          const sameP1Flag = feats[2];
          const sameAllFlag = feats[1];
          const lrP = scoreLinear(weights, feats);

          // A. Same-series ban sheet (unclamped ranking preserves P1 > P2 > meta30d order!).
          const sheetVal = sameP1Flag * 2 + sameAllFlag * 1 + meta30p * 0.5;
          // B. Historical opponent ban frequency (smoothed, tie-broken lightly by meta30d).
          const oppVal = oppN > 0 ? oppRate * 0.9 + meta30p * 0.1 : meta30p;
          // C. Recent 30d meta baseline.
          const metaVal = meta30p;
          // D. Recency-weighted opponent baseline blended with 30d meta.
          const recVal = 0.55 * oppRec + 0.45 * meta30p;
          // F. Interpretable ensemble combining logReg + ban-sheet + recency + target comfort + meta30d.
          const ensVal = 0.45 * lrP + 0.25 * recVal + 0.18 * (sameP1Flag * 0.35 + sameAllFlag * 0.15) + 0.12 * targetPick;

          sSheetRank.set(c, sheetVal);
          sOppRank.set(c, oppVal);
          sMeta30Rank.set(c, metaVal);
          sRecencyRank.set(c, recVal);
          sLogRegRank.set(c, lrP);
          sEnsRank.set(c, ensVal);

          sSheetProb.set(c, Math.min(0.99, Math.max(0.001, sheetVal)));
          sOppProb.set(c, Math.min(0.99, Math.max(0.001, oppVal)));
          sMeta30Prob.set(c, Math.min(0.99, Math.max(0.001, metaVal)));
          sRecencyProb.set(c, Math.min(0.99, Math.max(0.001, recVal)));
          sLogRegProb.set(c, lrP);
          sEnsProb.set(c, Math.min(0.99, Math.max(0.001, ensVal)));
        }

        const hasPriorSeriesGame = priorGames.length > 0;
        accSheet.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sSheetRank), sSheetProb, actual);
        accOpp.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sOppRank), sOppProb, actual);
        accMeta30.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sMeta30Rank), sMeta30Prob, actual);
        accRecency.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sRecencyRank), sRecencyProb, actual);
        accLogReg.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sLogRegRank), sLogRegProb, actual);
        accEns.record(series.seriesKey, g.gameIndex, hasPriorSeriesGame, t.side, rankByScore(sEnsRank), sEnsProb, actual);
      }
    }
    pendingQueue.push(series);
  }

  const ensRows = accEns.getTop5Rows();
  const sheetRows = accSheet.getTop5Rows();
  const oppRows = accOpp.getTop5Rows();
  const metaRows = accMeta30.getTop5Rows();

  const pairDiff = (a: typeof ensRows, b: typeof ensRows) =>
    clusterBootstrapCI(a.map((r, i) => ({ seriesKey: r.seriesKey, value: r.value - b[i].value })));

  const ensG25 = ensRows.filter((r) => r.gameIndex >= 2 && r.hasPriorSeriesGame);
  const sheetG25 = sheetRows.filter((r) => r.gameIndex >= 2 && r.hasPriorSeriesGame);
  const g25Series = new Set(ensG25.map((r) => r.seriesKey)).size;
  const g25BanSheet = sheetG25.length === 0 ? 0 : sheetG25.reduce((s, r) => s + r.value, 0) / sheetG25.length;
  const g25Ens = ensG25.length === 0 ? 0 : ensG25.reduce((s, r) => s + r.value, 0) / ensG25.length;

  return {
    method: "phase1-ban-eval-strict-chronological-v1",
    trainSplit: {
      year: "2025",
      games: trainGroups.reduce((s, g) => s + g.games.length, 0),
      series: trainGroups.length,
    },
    evalSplit: {
      year: "2026",
      games: evalGamesCount,
      series: evalGroups.length,
      teamGames: ensRows.length,
      phase1Bans: ensRows.length * 3,
    },
    candidateUniverseNote: "Strictly previously observed champions minus Fearless-spent picks from earlier games of the current series.",
    models: {
      sameSeriesBanSheet: accSheet.finalize(),
      historicalOppBanFreq: accOpp.finalize(),
      recentMeta30d: accMeta30.finalize(),
      recencyWeightedOpp: accRecency.finalize(),
      logisticRegression2025: accLogReg.finalize(),
      chronologicalEnsemble: accEns.finalize(),
    },
    pairedDiffVsBanSheetTop5: pairDiff(ensRows, sheetRows),
    pairedDiffVsOppFreqTop5: pairDiff(ensRows, oppRows),
    pairedDiffVsMeta30dTop5: pairDiff(ensRows, metaRows),
    games2to5Summary: {
      teamGames: ensG25.length,
      seriesCount: g25Series,
      banSheetTop5: g25BanSheet,
      ensembleTop5: g25Ens,
      pairedDiffTop5: pairDiff(ensG25, sheetG25),
    },
    logisticWeights: weights,
    featureNames: FEATURE_NAMES,
  };
}
