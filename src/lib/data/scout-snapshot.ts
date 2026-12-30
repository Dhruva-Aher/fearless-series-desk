import type {
  HistoricalDraft,
  TendencyPack,
  TendencyStat,
} from "@/lib/types";
import { listPatches, computeTendencyPack } from "@/lib/tendencies/compute";
import { SOLID_SAMPLE } from "@/lib/insights/confidence";
import { suppressAgainstParent, suppressCells } from "@/lib/data/suppress-cells";
import { buildSelfScout, type SelfScout } from "@/lib/insights/selfScout";
import { buildWinImpact, type WinImpact } from "@/lib/insights/winImpact";
import {
  buildRecommendationDataset,
  recommendationEvidenceFromDataset,
  type CompactEvidenceTable,
  type DecayedEvidenceTable,
  type RecommendationDataset,
  type RecommendationEvidence,
} from "@/lib/analytics/evidence";
import { DEFAULT_PRIOR_STRENGTH } from "@/lib/analytics/estimate";
import type { NestedBacktestResult, WalkForwardResult } from "@/lib/analytics/backtest";
import type { RecommendationModelConfig } from "@/lib/analytics/models";

/** Minimum number of games required before any opponent or patch scope may be published. */
export const MIN_PUBLIC_GAMES = SOLID_SAMPLE;

/** Standardized UI message displayed whenever a requested scope is suppressed for privacy/sample size. */
export const PUBLIC_SUPPRESSED_MESSAGE = `Not enough games to show publicly (n<${MIN_PUBLIC_GAMES})`;

const FULL_DATE_PATTERN = /^(\d{4})/;

/** Reduce any date string to a coarse 4-digit year only (no exact YYYY-MM-DD in public payloads). */
export function coarseYear(value: string | undefined | null): string {
  if (!value) return "";
  const match = FULL_DATE_PATTERN.exec(value.trim());
  return match ? match[1] : "";
}

function toPublicDateRange(range: { from: string; to: string } | undefined | null): { from: string; to: string } {
  if (!range) return { from: "", to: "" };
  return {
    from: coarseYear(range.from),
    to: coarseYear(range.to),
  };
}

function applyComplementarySuppression<T>(
  parentTotal: number,
  entries: Array<[string, T]>,
  getTotal: (value: T) => number,
): Record<string, T> {
  if (parentTotal < MIN_PUBLIC_GAMES) return {};
  const kept = entries
    .filter(([, value]) => getTotal(value) >= MIN_PUBLIC_GAMES)
    .sort((a, b) => getTotal(a[1]) - getTotal(b[1]) || a[0].localeCompare(b[0]));

  while (kept.length > 0) {
    const sum = kept.reduce((acc, [, value]) => acc + getTotal(value), 0);
    const residual = parentTotal - sum;
    if (residual === 0 || residual >= MIN_PUBLIC_GAMES) break;
    kept.shift();
  }

  return Object.fromEntries(kept);
}

function isAllowedCount(value: number): boolean {
  return value === 0 || value >= MIN_PUBLIC_GAMES;
}

const SMALL_SAMPLE_TEXT_PATTERN = /\bn\s*=\s*([1-4])\b/i;

function hasSmallRatioInText(text: string | undefined): boolean {
  if (!text) return false;
  if (SMALL_SAMPLE_TEXT_PATTERN.test(text)) return true;
  for (const match of text.matchAll(/\b(\d+)\/(\d+)\b/g)) {
    const numerator = Number(match[1]);
    const denominator = Number(match[2]);
    if (
      (numerator > 0 && numerator < MIN_PUBLIC_GAMES)
      || (denominator > 0 && denominator < MIN_PUBLIC_GAMES)
    ) {
      return true;
    }
  }
  return false;
}

function stripThinWinSplit(detail: string): string {
  return detail
    .replace(/\s*C9 won \d+\/\d+ games when the opponent had it and \d+\/\d+ without it\./g, (sentence) =>
      hasSmallRatioInText(sentence) ? "" : sentence,
    )
    .trim();
}

function toPublicByGameIndex(
  parentSampleSize: number,
  parentCount: number,
  byGameIndex: TendencyStat["byGameIndex"],
): TendencyStat["byGameIndex"] {
  const candidates: Array<[string, { count: number; sampleSize: number; rate: number }]> = [];
  for (const gameIndex of [1, 2, 3, 4, 5] as const) {
    const split = byGameIndex?.[gameIndex];
    if (!split) continue;
    if (split.sampleSize < MIN_PUBLIC_GAMES || !isAllowedCount(split.count)) continue;
    candidates.push([
      String(gameIndex),
      {
        count: split.count,
        sampleSize: split.sampleSize,
        rate: split.rate,
      },
    ]);
  }
  const bySample = applyComplementarySuppression(
    parentSampleSize,
    candidates,
    (split) => split.sampleSize,
  );
  // Enforce both sampleSize and count residuals against the parent row.
  const keptEntries = Object.entries(bySample).sort(
    (a, b) => a[1].sampleSize - b[1].sampleSize || a[0].localeCompare(b[0]),
  );
  while (keptEntries.length > 0) {
    const countSum = keptEntries.reduce((acc, [, s]) => acc + s.count, 0);
    const countResidual = parentCount - countSum;
    const sampleSum = keptEntries.reduce((acc, [, s]) => acc + s.sampleSize, 0);
    const sampleResidual = parentSampleSize - sampleSum;
    const countOk = countResidual === 0 || countResidual >= MIN_PUBLIC_GAMES;
    const sampleOk = sampleResidual === 0 || sampleResidual >= MIN_PUBLIC_GAMES;
    if (countOk && sampleOk) break;
    keptEntries.shift();
  }
  const out: TendencyStat["byGameIndex"] = {};
  for (const [key, split] of keptEntries) {
    out[Number(key) as 1 | 2 | 3 | 4 | 5] = split;
  }
  return out;
}

function toPublicTendencyStat(row: TendencyStat): TendencyStat | null {
  if (row.sampleSize < MIN_PUBLIC_GAMES || !isAllowedCount(row.count)) return null;
  return {
    championId: row.championId,
    count: row.count,
    sampleSize: row.sampleSize,
    rate: row.rate,
    byGameIndex: toPublicByGameIndex(row.sampleSize, row.count, row.byGameIndex),
  };
}

function toPublicAnswerAfterBan(
  row: TendencyPack["answersAfterBan"][number],
): TendencyPack["answersAfterBan"][number] | null {
  if (row.sampleSize < MIN_PUBLIC_GAMES || !isAllowedCount(row.count)) return null;
  return {
    bannedChampionId: row.bannedChampionId,
    answerChampionId: row.answerChampionId,
    count: row.count,
    sampleSize: row.sampleSize,
    rate: row.rate,
  };
}

function toPublicPack(pack: TendencyPack): TendencyPack {
  return {
    opponentId: pack.opponentId,
    patchFilter: pack.patchFilter,
    matchCount: pack.matchCount,
    dateRange: toPublicDateRange(pack.dateRange),
    topBans: (pack.topBans ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    topPicks: (pack.topPicks ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    blindPriorities: (pack.blindPriorities ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    answersAfterBan: (pack.answersAfterBan ?? [])
      .map(toPublicAnswerAfterBan)
      .filter((r): r is TendencyPack["answersAfterBan"][number] => r !== null),
    gameIndexShiftNotes: (pack.gameIndexShiftNotes ?? []).filter((note) => !hasSmallRatioInText(note)),
  };
}

function toPublicWinImpact(impact: WinImpact): WinImpact {
  const allRows = impact.rows ?? [];
  const rows = allRows.flatMap((row) => {
    if (row.sampleSize < MIN_PUBLIC_GAMES || !isAllowedCount(row.count)) return [];
    const detail = stripThinWinSplit(row.detail);
    if (
      hasSmallRatioInText(row.title)
      || hasSmallRatioInText(detail)
      || hasSmallRatioInText(row.caveat)
      || hasSmallRatioInText(row.basis)
    ) {
      return [];
    }
    return [{
      id: row.id,
      title: row.title,
      detail,
      count: row.count,
      sampleSize: row.sampleSize,
      basis: row.basis,
      lowConfidence: row.lowConfidence,
      ...(row.caveat !== undefined ? { caveat: row.caveat } : {}),
    }];
  });
  const suppressedCount = allRows.length - rows.length;
  return {
    draftCount: impact.draftCount,
    hidden: impact.hidden + suppressedCount,
    rows,
  };
}

function toPublicSelfScout(scout: SelfScout): SelfScout {
  const shifts = scout.shifts === null
    ? null
    : scout.shifts
      .filter(
        (shift) =>
          shift.game1.sampleSize >= MIN_PUBLIC_GAMES
          && isAllowedCount(shift.game1.count)
          && shift.later.sampleSize >= MIN_PUBLIC_GAMES
          && isAllowedCount(shift.later.count),
      )
      .map((shift) => ({
        championId: shift.championId,
        game1: {
          count: shift.game1.count,
          sampleSize: shift.game1.sampleSize,
        },
        later: {
          count: shift.later.count,
          sampleSize: shift.later.sampleSize,
        },
        lowConfidence: shift.lowConfidence,
      }));
  return {
    draftCount: scout.draftCount,
    lowConfidence: scout.lowConfidence,
    game1Count: scout.game1Count >= MIN_PUBLIC_GAMES ? scout.game1Count : 0,
    laterCount: scout.laterCount >= MIN_PUBLIC_GAMES ? scout.laterCount : 0,
    bans: (scout.bans ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    picks: (scout.picks ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    earlyPicks: (scout.earlyPicks ?? []).map(toPublicTendencyStat).filter((r): r is TendencyStat => r !== null),
    shifts: shifts && shifts.length > 0 ? shifts : null,
  };
}

function toPublicScoutSummary(summary: ScoutSummary): ScoutSummary {
  return {
    pack: toPublicPack(summary.pack),
    winImpact: toPublicWinImpact(summary.winImpact),
    selfScout: toPublicSelfScout(summary.selfScout),
    recommendationPriorStrength: summary.recommendationPriorStrength,
  };
}

function emptyCompactTable(): CompactEvidenceTable {
  return {
    draftCount: 0,
    seriesCount: 0,
    dateRange: { from: "", to: "" },
    byChampion: {},
  };
}

/** Apply parent/child differencing suppression to a keyed set of disjoint scopes. */
function guardChildren<T extends CompactEvidenceTable>(
  parent: CompactEvidenceTable,
  children: Record<string, T>,
): Record<string, CompactEvidenceTable> {
  const keys = Object.keys(children);
  const guarded = suppressAgainstParent(parent, keys.map((key) => children[key]), MIN_PUBLIC_GAMES);
  return Object.fromEntries(keys.map((key, index) => [key, guarded[index]]));
}

function toPublicCompactTable(table: CompactEvidenceTable): CompactEvidenceTable {
  const suppressSeries = table.seriesCount > 0 && table.seriesCount < MIN_PUBLIC_GAMES;
  const byChampion: CompactEvidenceTable["byChampion"] = {};
  for (const [championId, tuple] of Object.entries(table.byChampion ?? {})) {
    byChampion[championId] = suppressSeries
      ? [tuple[0], tuple[1], tuple[2], tuple[3], tuple[4], 0, 0, 0, 0]
      : [...tuple];
  }
  return suppressCells({
    draftCount: table.draftCount,
    seriesCount: suppressSeries ? 0 : table.seriesCount,
    dateRange: toPublicDateRange(table.dateRange),
    byChampion,
  }, MIN_PUBLIC_GAMES);
}

function emptyDecayedTable(table: DecayedEvidenceTable): DecayedEvidenceTable {
  return {
    method: table.method,
    halfLifeSeries: table.halfLifeSeries,
    effectiveDraftWeight: 0,
    byChampion: {},
  };
}

function isAllowedChildWeight(parentTotal: number, childWeight: number): boolean {
  if (childWeight === 0) return true;
  if (childWeight < MIN_PUBLIC_GAMES) return false;
  const residual = parentTotal - childWeight;
  return residual === 0 || residual >= MIN_PUBLIC_GAMES;
}

/** Decayed weights are dependent on the raw counts, so withheld counts withhold them too. */
function toPublicDecayedTable(
  table: DecayedEvidenceTable,
  counts: CompactEvidenceTable | undefined,
): DecayedEvidenceTable {
  const byChampion: DecayedEvidenceTable["byChampion"] = {};
  for (const [championId, entry] of Object.entries(table.byChampion ?? {})) {
    const tuple = counts?.byChampion[championId];
    const hidden = (value: number, unavailable: number) =>
      !tuple || tuple[unavailable] === counts.draftCount || (value > 0 && value < MIN_PUBLIC_GAMES);
    const hidePicks = hidden(entry.picks, 1);
    const hideBans = hidden(entry.bans, 3);
    byChampion[championId] = {
      picks: hidePicks ? 0 : entry.picks,
      pickOpportunities: hidePicks ? 0 : entry.pickOpportunities,
      bans: hideBans ? 0 : entry.bans,
      banOpportunities: hideBans ? 0 : entry.banOpportunities,
      preDraftOpportunities: entry.preDraftOpportunities,
    };
  }
  return {
    method: table.method,
    halfLifeSeries: table.halfLifeSeries,
    effectiveDraftWeight: table.effectiveDraftWeight,
    byChampion,
  };
}

export function toPublicRecommendationDataset(dataset: RecommendationDataset): RecommendationDataset {
  const populationByOpponent: RecommendationDataset["populationByOpponent"] = {};
  for (const [oppId, table] of Object.entries(dataset.populationByOpponent ?? {})) {
    if (table.draftCount < MIN_PUBLIC_GAMES) continue;
    populationByOpponent[oppId] = toPublicCompactTable(table);
  }

  const byOpponent: RecommendationDataset["byOpponent"] = {};
  for (const [oppId, bucket] of Object.entries(dataset.byOpponent ?? {})) {
    if (!bucket?.opponentAll || bucket.opponentAll.draftCount < MIN_PUBLIC_GAMES) continue;
    const parentCount = bucket.opponentAll.draftCount;
    const opponentAll = toPublicCompactTable(bucket.opponentAll);

    const rawPatchEntries = Object.entries(bucket.byPatch ?? {}).map(
      ([patch, table]): [string, CompactEvidenceTable] => [patch, toPublicCompactTable(table)],
    );
    const byPatch = applyComplementarySuppression(parentCount, rawPatchEntries, (t) => t.draftCount);

    const rawGameEntries = Object.entries(bucket.byGameIndex ?? {})
      .filter(([, table]) => Boolean(table))
      .map(([gameKey, table]): [string, CompactEvidenceTable] => [gameKey, toPublicCompactTable(table!)]);
    const byGameIndexMap = applyComplementarySuppression(parentCount, rawGameEntries, (t) => t.draftCount);
    const byGameIndex: RecommendationDataset["byOpponent"][string]["byGameIndex"] = {};
    for (const [gameKey, table] of Object.entries(byGameIndexMap)) {
      byGameIndex[gameKey as unknown as HistoricalDraft["seriesGameIndex"]] = table;
    }

    const byPatchAndGame: RecommendationDataset["byOpponent"][string]["byPatchAndGame"] = {};
    for (const [patch, gameMap] of Object.entries(bucket.byPatchAndGame ?? {})) {
      const parentPatch = byPatch[patch];
      if (!gameMap || !parentPatch) continue;
      const rawPG = Object.entries(gameMap)
        .filter(([, table]) => Boolean(table))
        .map(([gameKey, table]): [string, CompactEvidenceTable] => [gameKey, toPublicCompactTable(table!)]);
      const keptPG = applyComplementarySuppression(parentPatch.draftCount, rawPG, (t) => t.draftCount);
      if (Object.keys(keptPG).length > 0) {
        const typedGames: Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>> = {};
        for (const [gameKey, table] of Object.entries(keptPG)) {
          typedGames[gameKey as unknown as HistoricalDraft["seriesGameIndex"]] = table;
        }
        byPatchAndGame[patch] = typedGames;
      }
    }

    const recent = bucket.recent && isAllowedChildWeight(parentCount, bucket.recent.draftCount)
      ? guardChildren(opponentAll, { recent: toPublicCompactTable(bucket.recent) }).recent
      : emptyCompactTable();
    const decayed = bucket.decayed && isAllowedChildWeight(parentCount, bucket.decayed.effectiveDraftWeight)
      ? toPublicDecayedTable(bucket.decayed, opponentAll)
      : emptyDecayedTable(bucket.decayed);

    const guardedByPatch = guardChildren(opponentAll, byPatch);
    const guardedPatchAndGame: RecommendationEvidence["byPatchAndGame"] = {};
    for (const [patch, games] of Object.entries(byPatchAndGame)) {
      guardedPatchAndGame[patch] = guardChildren(guardedByPatch[patch], games as Record<string, CompactEvidenceTable>);
    }

    byOpponent[oppId] = {
      seriesCount: bucket.seriesCount,
      opponentAll,
      recent,
      decayed,
      byPatch: guardedByPatch,
      byGameIndex: guardChildren(opponentAll, byGameIndex as Record<string, CompactEvidenceTable>),
      byPatchAndGame: guardedPatchAndGame,
    };
  }

  return {
    method: dataset.method,
    populationByOpponent,
    byOpponent,
  };
}

function toPublicModelConfig(config: RecommendationModelConfig): RecommendationModelConfig {
  return {
    method: config.method,
    pickModel: config.pickModel,
    banModel: config.banModel,
    selectionMetric: config.selectionMetric,
    selectedFromSeries: config.selectedFromSeries,
    trainedThrough: coarseYear(config.trainedThrough),
  };
}

function toPublicRecommendationEvidence(evidence: RecommendationEvidence): RecommendationEvidence {
  const parentCount = evidence.opponentAll.draftCount;
  const rawPatchEntries = Object.entries(evidence.byPatch ?? {}).map(
    ([patch, table]): [string, CompactEvidenceTable] => [patch, toPublicCompactTable(table)],
  );
  const byPatch = applyComplementarySuppression(parentCount, rawPatchEntries, (t) => t.draftCount);

  const rawGameEntries = Object.entries(evidence.byGameIndex ?? {})
    .filter(([, table]) => Boolean(table))
    .map(([gameKey, table]): [string, CompactEvidenceTable] => [gameKey, toPublicCompactTable(table!)]);
  const byGameIndexMap = applyComplementarySuppression(parentCount, rawGameEntries, (t) => t.draftCount);
  const byGameIndex: RecommendationEvidence["byGameIndex"] = {};
  for (const [gameKey, table] of Object.entries(byGameIndexMap)) {
    byGameIndex[gameKey as unknown as HistoricalDraft["seriesGameIndex"]] = table;
  }

  const byPatchAndGame: RecommendationEvidence["byPatchAndGame"] = {};
  for (const [patch, gameMap] of Object.entries(evidence.byPatchAndGame ?? {})) {
    const parentPatch = byPatch[patch];
    if (!gameMap || !parentPatch) continue;
    const rawPG = Object.entries(gameMap)
      .filter(([, table]) => Boolean(table))
      .map(([gameKey, table]): [string, CompactEvidenceTable] => [gameKey, toPublicCompactTable(table!)]);
    const keptPG = applyComplementarySuppression(parentPatch.draftCount, rawPG, (t) => t.draftCount);
    if (Object.keys(keptPG).length > 0) {
      const typedGames: Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>> = {};
      for (const [gameKey, table] of Object.entries(keptPG)) {
        typedGames[gameKey as unknown as HistoricalDraft["seriesGameIndex"]] = table;
      }
      byPatchAndGame[patch] = typedGames;
    }
  }

  const opponentAll = toPublicCompactTable(evidence.opponentAll);
  const guardedPatchAndGame: RecommendationEvidence["byPatchAndGame"] = {};
  const guardedByPatch = guardChildren(opponentAll, byPatch);
  for (const [patch, games] of Object.entries(byPatchAndGame)) {
    guardedPatchAndGame[patch] = guardChildren(guardedByPatch[patch], games as Record<string, CompactEvidenceTable>);
  }

  return {
    method: evidence.method,
    opponentId: evidence.opponentId,
    opponentSeriesCount:
      evidence.opponentSeriesCount > 0 && evidence.opponentSeriesCount < MIN_PUBLIC_GAMES
        ? 0
        : evidence.opponentSeriesCount,
    population: toPublicCompactTable(evidence.population),
    recent: evidence.recent && isAllowedChildWeight(parentCount, evidence.recent.draftCount)
      ? guardChildren(opponentAll, { recent: toPublicCompactTable(evidence.recent) }).recent
      : emptyCompactTable(),
    decayed: evidence.decayed && isAllowedChildWeight(parentCount, evidence.decayed.effectiveDraftWeight)
      ? toPublicDecayedTable(evidence.decayed, opponentAll)
      : emptyDecayedTable(evidence.decayed),
    opponentAll,
    byPatch: guardedByPatch,
    byGameIndex: guardChildren(opponentAll, byGameIndex as Record<string, CompactEvidenceTable>),
    byPatchAndGame: guardedPatchAndGame,
  };
}

function suppressOpponentPatches(summaries: Record<string, ScoutSummary>): Record<string, ScoutSummary> {
  const all = summaries.all;
  if (!all?.pack || all.pack.matchCount < MIN_PUBLIC_GAMES) return {};
  const patchEntries = Object.entries(summaries)
    .filter(([patch]) => patch !== "all")
    .map(([patch, summary]): [string, ScoutSummary] => [patch, toPublicScoutSummary(summary)]);
  const keptPatches = applyComplementarySuppression(
    all.pack.matchCount,
    patchEntries,
    (summary) => summary.pack.matchCount,
  );
  return {
    all: toPublicScoutSummary(all),
    ...keptPatches,
  };
}

export interface BacktestSummaryArtifact {
  generatedAt: string;
  source: string;
  result: WalkForwardResult;
  nested: NestedBacktestResult;
}

export interface ScoutSummary {
  pack: TendencyPack;
  winImpact: WinImpact;
  selfScout: SelfScout;
  recommendationPriorStrength: number;
}

export interface ScoutSnapshot {
  snapshotDate: string;
  totalGames: number;
  opponentCount: number;
  scope: string;
  championNames: Record<string, string>;
  opponents: Record<string, Record<string, ScoutSummary>>;
  recommendationDataset: RecommendationDataset;
  recommendationPriorStrength: number;
  recommendationModelConfig: RecommendationModelConfig;
}

export interface ScoutSnapshotApiPayload {
  source: "aggregate-snapshot";
  opponentId: string;
  snapshotDate: string;
  provenance: string;
  scope: string;
  championNames: Record<string, string>;
  summaries: Record<string, ScoutSummary>;
  recommendationEvidence: RecommendationEvidence;
  recommendationPriorStrength: number;
  recommendationModelConfig: RecommendationModelConfig;
  playerIntelligence?: import("@/lib/insights/players").PlayerIntelligence;
  playerIntelligencePending?: boolean;
  backtestSummary?: BacktestSummaryArtifact;
}

export function buildOpponentScoutSummaries(
  opponentId: string,
  drafts: HistoricalDraft[],
  recommendationPriorStrength = DEFAULT_PRIOR_STRENGTH,
): Record<string, ScoutSummary> {
  const opponentDrafts = drafts.filter((draft) => draft.opponentId === opponentId);
  const patches = ["all", ...listPatches(opponentId, opponentDrafts)];

  const entries: Array<[string, ScoutSummary]> = [];
  for (const patch of patches) {
    const scopedDrafts =
      patch === "all"
        ? opponentDrafts
        : opponentDrafts.filter((draft) => draft.patch === patch);
    if (scopedDrafts.length < MIN_PUBLIC_GAMES) continue;
    const pack = computeTendencyPack(opponentId, patch, opponentDrafts);
    if (pack.matchCount < MIN_PUBLIC_GAMES) continue;
    entries.push([
      patch,
      toPublicScoutSummary({
        pack,
        winImpact: buildWinImpact(scopedDrafts),
        selfScout: buildSelfScout(opponentId, patch, scopedDrafts),
        recommendationPriorStrength,
      }),
    ]);
  }
  return suppressOpponentPatches(Object.fromEntries(entries));
}

export function buildScoutSnapshot(
  datasets: Array<{ opponentId: string; drafts: HistoricalDraft[] }>,
  championNames: Record<string, string>,
  snapshotDate: string,
  recommendationPriorStrength = DEFAULT_PRIOR_STRENGTH,
  recommendationModelConfig: RecommendationModelConfig = {
    method: "nested-chronological-top3-v1",
    pickModel: "opponent-raw",
    banModel: "opponent-raw",
    selectionMetric: "top3-hit-then-mrr-then-simplest",
    selectedFromSeries: 0,
    trainedThrough: "",
  },
): ScoutSnapshot {
  const allDrafts = datasets.flatMap((dataset) => dataset.drafts);
  const opponents: ScoutSnapshot["opponents"] = {};
  for (const { opponentId } of datasets) {
    const summaries = buildOpponentScoutSummaries(opponentId, allDrafts, recommendationPriorStrength);
    if (Object.keys(summaries).length === 0) continue;
    opponents[opponentId] = summaries;
  }
  const recommendationDataset = toPublicRecommendationDataset(
    buildRecommendationDataset(
      allDrafts,
      datasets.map((dataset) => dataset.opponentId),
    ),
  );
  // Publish totalGames as the sum of published opponent scopes so parent-minus-children
  // cannot reconstruct suppressed opponents (e.g. LOUD n=2).
  const totalGames = Object.values(opponents).reduce((total, opp) => total + (opp.all?.pack.matchCount ?? 0), 0);
  const opponentCount = Object.keys(opponents).length;
  const publicChampionNames: Record<string, string> = {};
  for (const [id, name] of Object.entries(championNames)) {
    publicChampionNames[id] = name;
  }
  return {
    snapshotDate,
    totalGames,
    opponentCount,
    scope: `Official GRID C9 games against ${opponentCount} tracked opponents (${totalGames} total games; scopes with fewer than ${MIN_PUBLIC_GAMES} games omitted); matchup-specific, not the full league-wide dataset.`,
    championNames: publicChampionNames,
    opponents,
    recommendationDataset,
    recommendationPriorStrength,
    recommendationModelConfig: toPublicModelConfig(recommendationModelConfig),
  };
}

const BACKTEST_COUNT_KEYS = new Set([
  "count",
  "sampleSize",
  "draftCount",
  "matchCount",
  "seriesCount",
  "opponentSeriesCount",
  "hits",
  "headlineHits",
  "decisions",
  "candidateObservations",
]);

function isSmallPositiveCount(value: unknown): boolean {
  return typeof value === "number" && value > 0 && value < MIN_PUBLIC_GAMES;
}

function sanitizePublicBacktestNode<T>(value: T): T {
  if (Array.isArray(value)) {
    const filtered = value
      .filter((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return true;
        const rec = item as Record<string, unknown>;
        return !isSmallPositiveCount(rec.count);
      })
      .map((item) => sanitizePublicBacktestNode(item));
    return filtered as T;
  }
  if (!value || typeof value !== "object") return value;
  const input = value as Record<string, unknown>;
  const suppressHeadline = isSmallPositiveCount(input.headlineHits);
  const top1Rec = input.top1 && typeof input.top1 === "object" ? (input.top1 as Record<string, unknown>) : null;
  const suppressTop1 = top1Rec ? isSmallPositiveCount(top1Rec.hits) : false;
  const top3Rec = input.top3 && typeof input.top3 === "object" ? (input.top3 as Record<string, unknown>) : null;
  const suppressTop3 = top3Rec ? isSmallPositiveCount(top3Rec.hits) : false;
  const top5Rec = input.top5 && typeof input.top5 === "object" ? (input.top5 as Record<string, unknown>) : null;
  const suppressTop5 = top5Rec ? isSmallPositiveCount(top5Rec.hits) : false;

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(input)) {
    // Drop entire metric blocks whose backing hit count is in 1..4 so rates cannot invert it.
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const rec = entry as Record<string, unknown>;
      if (isSmallPositiveCount(rec.hits) || isSmallPositiveCount(rec.decisions) || isSmallPositiveCount(rec.candidateObservations)) {
        continue;
      }
      out[key] = sanitizePublicBacktestNode(entry);
      continue;
    }
    if (suppressHeadline && (key === "headlineHits" || key === "headlinePrecision")) continue;
    if (suppressTop1 && key === "precisionAt1") continue;
    if (suppressTop3 && key === "precisionAt3") continue;
    if (suppressTop5 && key === "precisionAt5") continue;
    if (BACKTEST_COUNT_KEYS.has(key) && isSmallPositiveCount(entry)) continue;
    out[key] = Array.isArray(entry) ? sanitizePublicBacktestNode(entry) : entry;
  }
  return out as T;
}

function toPublicBacktestSummary(summary: BacktestSummaryArtifact): BacktestSummaryArtifact {
  return sanitizePublicBacktestNode({
    ...summary,
    result: {
      ...summary.result,
      data: {
        ...summary.result.data,
        from: coarseYear(summary.result.data.from),
        to: coarseYear(summary.result.data.to),
      },
      test: {
        ...summary.result.test,
        period: {
          ...summary.result.test.period,
          ...toPublicDateRange(summary.result.test.period),
        },
      },
    },
    nested: {
      ...summary.nested,
      period: toPublicDateRange(summary.nested.period),
      deploymentModelConfig: toPublicModelConfig(summary.nested.deploymentModelConfig),
    },
  });
}

export function scoutSnapshotApiPayload(
  snapshot: ScoutSnapshot,
  opponentId: string,
  backtestSummary?: BacktestSummaryArtifact,
): ScoutSnapshotApiPayload | null {
  const rawSummaries = snapshot.opponents[opponentId];
  if (!rawSummaries) return null;

  const summaries = suppressOpponentPatches(rawSummaries);
  if (!summaries.all) return null;

  const rawEvidence = snapshot.recommendationDataset
    // Suppress per opponent before population sums, so no payload difference recovers a cell.
    ? recommendationEvidenceFromDataset(toPublicRecommendationDataset(snapshot.recommendationDataset), opponentId)
    : null;
  if (!rawEvidence || rawEvidence.opponentAll.draftCount < MIN_PUBLIC_GAMES) return null;

  const publishedOpponents = Object.entries(snapshot.recommendationDataset?.populationByOpponent ?? {})
    .filter(([, table]) => table.draftCount >= MIN_PUBLIC_GAMES);
  const publishedTotalGames = publishedOpponents.length > 0
    ? publishedOpponents.reduce((sum, [, table]) => sum + table.draftCount, 0)
    : snapshot.totalGames;
  const publishedOpponentCount = publishedOpponents.length || snapshot.opponentCount;

  const publicChampionNames: Record<string, string> = {};
  for (const [id, name] of Object.entries(snapshot.championNames ?? {})) {
    publicChampionNames[id] = name;
  }

  return {
    source: "aggregate-snapshot",
    opponentId,
    snapshotDate: snapshot.snapshotDate,
    provenance: `Official GRID aggregate snapshot · ${snapshot.snapshotDate} · ${publishedTotalGames} C9 games across ${publishedOpponentCount} opponents (scopes with n<${MIN_PUBLIC_GAMES} suppressed); this view is C9 vs ${opponentId}.`,
    scope: snapshot.scope,
    championNames: publicChampionNames,
    summaries,
    recommendationEvidence: toPublicRecommendationEvidence(rawEvidence),
    recommendationPriorStrength: snapshot.recommendationPriorStrength,
    recommendationModelConfig: toPublicModelConfig(snapshot.recommendationModelConfig),
    backtestSummary: backtestSummary ? toPublicBacktestSummary(backtestSummary) : undefined,
  };
}

export function emptyScoutSummary(
  opponentId: string,
  patchFilter: string | "all",
): ScoutSummary {
  return {
    pack: {
      opponentId,
      patchFilter,
      matchCount: 0,
      dateRange: { from: "", to: "" },
      topBans: [],
      topPicks: [],
      blindPriorities: [],
      answersAfterBan: [],
      gameIndexShiftNotes: [],
    },
    winImpact: { rows: [], hidden: 0, draftCount: 0 },
    selfScout: {
      draftCount: 0,
      lowConfidence: false,
      game1Count: 0,
      laterCount: 0,
      bans: [],
      picks: [],
      earlyPicks: [],
      shifts: null,
    },
    recommendationPriorStrength: DEFAULT_PRIOR_STRENGTH,
  };
}