import type { HistoricalDraft } from "@/lib/types";

export const EVIDENCE_METHOD = "fearless-opportunity-counts-v3";
export const BANS_BEFORE_FIRST_PICK_PER_SIDE = 3;
export const RECENT_SERIES_WINDOW = 10;
export const DECAY_HALF_LIFE_SERIES = 10;
const GAME_INDEXES = [1, 2, 3, 4, 5] as const;

export interface OpportunityCount {
  count: number;
  opportunities: number;
  rawCount: number;
  rawOpportunities: number;
  preDraftOpportunities: number;
  seriesCount: number;
  seriesOpportunities: number;
}

export interface ChampionEvidence {
  picks: OpportunityCount;
  bans: OpportunityCount;
}

export interface EvidenceTable {
  draftCount: number;
  seriesCount: number;
  dateRange: { from: string; to: string };
  byChampion: Record<string, ChampionEvidence>;
}

export type CompactChampionCounts = readonly number[];
type CompactChampionTuple = readonly [number, number, number, number, number, number, number, number, number];

export interface DecayedChampionEvidence {
  picks: number;
  pickOpportunities: number;
  bans: number;
  banOpportunities: number;
  preDraftOpportunities: number;
}

export interface DecayedEvidenceTable {
  method: string;
  halfLifeSeries: number;
  effectiveDraftWeight: number;
  byChampion: Record<string, DecayedChampionEvidence>;
}

export interface CompactEvidenceTable {
  draftCount: number;
  seriesCount: number;
  dateRange: EvidenceTable["dateRange"];
  byChampion: Record<string, CompactChampionCounts>;
}

export interface RecommendationEvidence {
  method: string;
  opponentId: string;
  opponentSeriesCount: number;
  population: CompactEvidenceTable;
  recent: CompactEvidenceTable;
  decayed: DecayedEvidenceTable;
  opponentAll: CompactEvidenceTable;
  byPatch: Record<string, CompactEvidenceTable>;
  byGameIndex: Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>>;
  byPatchAndGame: Record<
    string,
    Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>>
  >;
}

export interface PreparedRecommendationEvidence {
  method: string;
  opponentId: string;
  opponentSeriesCount: number;
  population: EvidenceTable;
  recent: EvidenceTable;
  decayed: DecayedEvidenceTable;
  byPatchAndGame: Record<
    string,
    Partial<Record<HistoricalDraft["seriesGameIndex"], EvidenceTable>>
  >;
  opponentAll: EvidenceTable;
  byPatch: Record<string, EvidenceTable>;
  byGameIndex: Partial<Record<HistoricalDraft["seriesGameIndex"], EvidenceTable>>;
}

export interface RecommendationDataset {
  method: string;
  populationByOpponent: Record<string, CompactEvidenceTable>;
  byOpponent: Record<
    string,
    {
      seriesCount: number;
      recent: CompactEvidenceTable;
      decayed: DecayedEvidenceTable;
      opponentAll: CompactEvidenceTable;
      byPatch: Record<string, CompactEvidenceTable>;
      byGameIndex: Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>>;
      byPatchAndGame: RecommendationEvidence["byPatchAndGame"];
    }
  >;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function validatedCompactCounts(
  championId: string,
  counts: CompactChampionCounts,
  draftCount: number,
  seriesCount: number,
): CompactChampionTuple {
  if (!Number.isSafeInteger(draftCount) || draftCount < 0 ||
      !Number.isSafeInteger(seriesCount) || seriesCount < 0 || counts.length !== 9) {
    throw new RangeError(`Invalid compact evidence shape for ${championId}.`);
  }
  const [pickCount, pickUnavailable, banCount, banUnavailable, spentUnavailable,
    pickSeriesCount, pickSeriesUnavailable, banSeriesCount, banSeriesUnavailable] = counts;
  if (
    pickCount === undefined || pickUnavailable === undefined ||
    banCount === undefined || banUnavailable === undefined || spentUnavailable === undefined ||
    pickSeriesCount === undefined || pickSeriesUnavailable === undefined ||
    banSeriesCount === undefined || banSeriesUnavailable === undefined ||
    ![pickCount, pickUnavailable, banCount, banUnavailable, spentUnavailable,
      pickSeriesCount, pickSeriesUnavailable, banSeriesCount, banSeriesUnavailable].every(
      (value, index) => Number.isSafeInteger(value) && value >= 0 &&
        value <= (index >= 5 ? seriesCount : draftCount),
    ) ||
    pickCount > draftCount - pickUnavailable ||
    banCount > draftCount - banUnavailable ||
    spentUnavailable > pickUnavailable || spentUnavailable > banUnavailable ||
    pickSeriesCount > seriesCount - pickSeriesUnavailable ||
    banSeriesCount > seriesCount - banSeriesUnavailable ||
    pickSeriesCount > pickCount || banSeriesCount > banCount
  ) {
    throw new RangeError(`Invalid compact opportunity counts for ${championId}.`);
  }
  return [pickCount, pickUnavailable, banCount, banUnavailable, spentUnavailable,
    pickSeriesCount, pickSeriesUnavailable, banSeriesCount, banSeriesUnavailable] as const;
}

function seriesId(draft: HistoricalDraft): string {
  return draft.matchId.replace(/-g[1-5]$/i, "");
}

function seriesGroups(drafts: HistoricalDraft[]): Array<{ id: string; date: string; drafts: HistoricalDraft[] }> {
  const groups = new Map<string, HistoricalDraft[]>();
  for (const draft of drafts) {
    const id = seriesId(draft);
    const current = groups.get(id) ?? [];
    current.push(draft);
    groups.set(id, current);
  }
  return [...groups].map(([id, rows]) => ({
    id,
    date: rows.map((row) => row.date).filter(isCalendarDate).sort()[0] ?? "",
    drafts: rows,
  }));
}

function buildDecayedEvidence(drafts: HistoricalDraft[], championIds: string[]): DecayedEvidenceTable {
  const datedGroups = seriesGroups(drafts)
    .filter((group) => group.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const byChampion = Object.fromEntries(championIds.map((championId) => [championId, {
    picks: 0,
    pickOpportunities: 0,
    bans: 0,
    banOpportunities: 0,
    preDraftOpportunities: 0,
  } satisfies DecayedChampionEvidence]));
  let effectiveDraftWeight = 0;
  const lastIndex = datedGroups.length - 1;

  datedGroups.forEach((group, groupIndex) => {
    const weight = Math.pow(0.5, (lastIndex - groupIndex) / DECAY_HALF_LIFE_SERIES);
    for (const draft of group.drafts) {
      effectiveDraftWeight += weight;
      for (const championId of championIds) {
        const evidence = byChampion[championId];
        evidence.picks += draft.opponentPicks.includes(championId) ? weight : 0;
        evidence.pickOpportunities += pickAvailable(draft, championId) ? weight : 0;
        evidence.bans += draft.opponentBans.includes(championId) ? weight : 0;
        evidence.banOpportunities += banAvailable(draft, championId) ? weight : 0;
        evidence.preDraftOpportunities += draft.spentEntering.includes(championId) ? 0 : weight;
      }
    }
  });

  return {
    method: "series-exponential-half-life-v1",
    halfLifeSeries: DECAY_HALF_LIFE_SERIES,
    effectiveDraftWeight,
    byChampion,
  };
}

function dateRange(drafts: HistoricalDraft[]): EvidenceTable["dateRange"] {
  const knownDates = drafts.map((draft) => draft.date).filter(isCalendarDate);
  knownDates.sort();
  return {
    from: knownDates[0] ?? "",
    to: knownDates.at(-1) ?? "",
  };
}

function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function pickAvailable(draft: HistoricalDraft, championId: string): boolean {
  if (draft.spentEntering.includes(championId)) return false;
  const phaseOneBans = [
    ...draft.ourBans.slice(0, BANS_BEFORE_FIRST_PICK_PER_SIDE),
    ...draft.opponentBans.slice(0, BANS_BEFORE_FIRST_PICK_PER_SIDE),
  ];
  return !phaseOneBans.includes(championId);
}

function banAvailable(draft: HistoricalDraft, championId: string): boolean {
  return !draft.spentEntering.includes(championId);
}

export function championIdsInDrafts(drafts: HistoricalDraft[]): string[] {
  return unique(
    drafts.flatMap((draft) => [
      ...draft.ourPicks,
      ...draft.opponentPicks,
      ...draft.ourBans,
      ...draft.opponentBans,
      ...draft.spentEntering,
    ]),
  ).sort();
}

export function buildEvidenceTable(
  drafts: HistoricalDraft[],
  championIds = championIdsInDrafts(drafts),
): EvidenceTable {
  const byChampion: Record<string, ChampionEvidence> = {};
  const groups = seriesGroups(drafts);

  for (const championId of championIds) {
    let pickCount = 0;
    let pickOpportunities = 0;
    let banCount = 0;
    let banOpportunities = 0;
    let preDraftOpportunities = 0;
    const pickSeriesCount = groups.filter((group) => group.drafts.some((draft) => draft.opponentPicks.includes(championId))).length;
    const pickSeriesOpportunities = groups.filter((group) => group.drafts.some((draft) => pickAvailable(draft, championId))).length;
    const banSeriesCount = groups.filter((group) => group.drafts.some((draft) => draft.opponentBans.includes(championId))).length;
    const banSeriesOpportunities = groups.filter((group) => group.drafts.some((draft) => banAvailable(draft, championId))).length;

    for (const draft of drafts) {
      if (draft.opponentPicks.includes(championId)) pickCount += 1;
      if (draft.opponentBans.includes(championId)) banCount += 1;
      if (pickAvailable(draft, championId)) pickOpportunities += 1;
      if (banAvailable(draft, championId)) banOpportunities += 1;
      if (!draft.spentEntering.includes(championId)) preDraftOpportunities += 1;
    }

    if (pickCount > pickOpportunities || banCount > banOpportunities) {
      throw new Error(
        `Historical ${championId} observations exceed defined opportunities (${pickCount}/${pickOpportunities} picks, ${banCount}/${banOpportunities} bans); verify spentEntering and draft records.`,
      );
    }

    byChampion[championId] = {
      picks: {
        count: pickCount,
        opportunities: pickOpportunities,
        rawCount: pickCount,
        rawOpportunities: drafts.length,
        preDraftOpportunities,
        seriesCount: pickSeriesCount,
        seriesOpportunities: pickSeriesOpportunities,
      },
      bans: {
        count: banCount,
        opportunities: banOpportunities,
        rawCount: banCount,
        rawOpportunities: drafts.length,
        preDraftOpportunities,
        seriesCount: banSeriesCount,
        seriesOpportunities: banSeriesOpportunities,
      },
    };
  }

  return { draftCount: drafts.length, seriesCount: groups.length, dateRange: dateRange(drafts), byChampion };
}

export function compactEvidenceTable(table: EvidenceTable): CompactEvidenceTable {
  return {
    draftCount: table.draftCount,
    seriesCount: table.seriesCount,
    dateRange: table.dateRange,
    byChampion: Object.fromEntries(
      Object.entries(table.byChampion).map(([championId, evidence]) => [
        championId,
        [
          evidence.picks.count,
          table.draftCount - evidence.picks.opportunities,
          evidence.bans.count,
          table.draftCount - evidence.bans.opportunities,
          table.draftCount - evidence.picks.preDraftOpportunities,
          evidence.picks.seriesCount,
          table.seriesCount - evidence.picks.seriesOpportunities,
          evidence.bans.seriesCount,
          table.seriesCount - evidence.bans.seriesOpportunities,
        ] as const,
      ]),
    ),
  };
}

export function materializeEvidenceTable(table: CompactEvidenceTable): EvidenceTable {
  return {
    draftCount: table.draftCount,
    seriesCount: table.seriesCount,
    dateRange: table.dateRange,
    byChampion: Object.fromEntries(
      Object.entries(table.byChampion).map(([championId, counts]) => {
        const [pickCount, pickUnavailable, banCount, banUnavailable, spentUnavailable,
          pickSeriesCount, pickSeriesUnavailable, banSeriesCount, banSeriesUnavailable] =
          validatedCompactCounts(championId, counts, table.draftCount, table.seriesCount);
        return [
          championId,
          {
            picks: {
              count: pickCount,
              opportunities: table.draftCount - pickUnavailable,
              rawCount: pickCount,
              rawOpportunities: table.draftCount,
              preDraftOpportunities: table.draftCount - spentUnavailable,
              seriesCount: pickSeriesCount,
              seriesOpportunities: table.seriesCount - pickSeriesUnavailable,
            },
            bans: {
              count: banCount,
              opportunities: table.draftCount - banUnavailable,
              rawCount: banCount,
              rawOpportunities: table.draftCount,
              preDraftOpportunities: table.draftCount - spentUnavailable,
              seriesCount: banSeriesCount,
              seriesOpportunities: table.seriesCount - banSeriesUnavailable,
            },
          },
        ];
      }),
    ),
  };
}

export function buildCompactEvidenceTable(
  drafts: HistoricalDraft[],
  championIds = championIdsInDrafts(drafts),
): CompactEvidenceTable {
  return compactEvidenceTable(buildEvidenceTable(drafts, championIds));
}

export function mergeEvidenceTables(
  tables: EvidenceTable[],
  championIds = unique(tables.flatMap((table) => Object.keys(table.byChampion))).sort(),
): EvidenceTable {
  const knownDates = tables.flatMap((table) => [table.dateRange.from, table.dateRange.to]).filter(Boolean).sort();
  const byChampion = Object.fromEntries(
    championIds.map((championId) => {
      const merged = tables.reduce(
        (total, table) => {
          const evidence = table.byChampion[championId];
          return {
            picks: {
              count: total.picks.count + (evidence?.picks.count ?? 0),
              opportunities: total.picks.opportunities + (evidence?.picks.opportunities ?? 0),
              rawCount: total.picks.rawCount + (evidence?.picks.rawCount ?? 0),
              rawOpportunities: total.picks.rawOpportunities + (evidence?.picks.rawOpportunities ?? 0),
              preDraftOpportunities: total.picks.preDraftOpportunities + (evidence?.picks.preDraftOpportunities ?? 0),
              seriesCount: total.picks.seriesCount + (evidence?.picks.seriesCount ?? 0),
              seriesOpportunities: total.picks.seriesOpportunities + (evidence?.picks.seriesOpportunities ?? 0),
            },
            bans: {
              count: total.bans.count + (evidence?.bans.count ?? 0),
              opportunities: total.bans.opportunities + (evidence?.bans.opportunities ?? 0),
              rawCount: total.bans.rawCount + (evidence?.bans.rawCount ?? 0),
              rawOpportunities: total.bans.rawOpportunities + (evidence?.bans.rawOpportunities ?? 0),
              preDraftOpportunities: total.bans.preDraftOpportunities + (evidence?.bans.preDraftOpportunities ?? 0),
              seriesCount: total.bans.seriesCount + (evidence?.bans.seriesCount ?? 0),
              seriesOpportunities: total.bans.seriesOpportunities + (evidence?.bans.seriesOpportunities ?? 0),
            },
          };
        },
        {
          picks: { count: 0, opportunities: 0, rawCount: 0, rawOpportunities: 0, preDraftOpportunities: 0, seriesCount: 0, seriesOpportunities: 0 },
          bans: { count: 0, opportunities: 0, rawCount: 0, rawOpportunities: 0, preDraftOpportunities: 0, seriesCount: 0, seriesOpportunities: 0 },
        },
      );
      return [championId, merged];
    }),
  );
  return {
    draftCount: tables.reduce((total, table) => total + table.draftCount, 0),
    seriesCount: tables.reduce((total, table) => total + table.seriesCount, 0),
    dateRange: { from: knownDates[0] ?? "", to: knownDates.at(-1) ?? "" },
    byChampion,
  };
}

export function mergeCompactEvidenceTables(
  tables: CompactEvidenceTable[],
  championIds = unique(tables.flatMap((table) => Object.keys(table.byChampion))).sort(),
): CompactEvidenceTable {
  const knownDates = tables.flatMap((table) => [table.dateRange.from, table.dateRange.to]).filter(Boolean).sort();
  const byChampion: Record<string, CompactChampionCounts> = {};
  for (const championId of championIds) {
    let pickCount = 0;
    let pickUnavailable = 0;
    let banCount = 0;
    let banUnavailable = 0;
    let spentUnavailable = 0;
    let pickSeriesCount = 0;
    let pickSeriesUnavailable = 0;
    let banSeriesCount = 0;
    let banSeriesUnavailable = 0;
    for (const table of tables) {
      const counts = validatedCompactCounts(
        championId,
        table.byChampion[championId] ?? [0, 0, 0, 0, 0, 0, 0, 0, 0],
        table.draftCount,
        table.seriesCount,
      );
      pickCount += counts[0];
      pickUnavailable += counts[1];
      banCount += counts[2];
      banUnavailable += counts[3];
      spentUnavailable += counts[4];
      pickSeriesCount += counts[5];
      pickSeriesUnavailable += counts[6];
      banSeriesCount += counts[7];
      banSeriesUnavailable += counts[8];
    }
    byChampion[championId] = [pickCount, pickUnavailable, banCount, banUnavailable, spentUnavailable,
      pickSeriesCount, pickSeriesUnavailable, banSeriesCount, banSeriesUnavailable];
  }
  return {
    draftCount: tables.reduce((total, table) => total + table.draftCount, 0),
    seriesCount: tables.reduce((total, table) => total + table.seriesCount, 0),
    dateRange: { from: knownDates[0] ?? "", to: knownDates.at(-1) ?? "" },
    byChampion,
  };
}

function buildOpponentCells(
  opponentDrafts: HistoricalDraft[],
  championIds: string[],
): RecommendationEvidence["byPatchAndGame"] {
  const patches = unique(opponentDrafts.map((draft) => draft.patch)).sort();
  return Object.fromEntries(
    patches.map((patch) => {
      const patchDrafts = opponentDrafts.filter((draft) => draft.patch === patch);
      const games = Object.fromEntries(
        GAME_INDEXES.flatMap((gameIndex) => {
          const gameDrafts = patchDrafts.filter((draft) => draft.seriesGameIndex === gameIndex);
          return gameDrafts.length
            ? [[gameIndex, buildCompactEvidenceTable(gameDrafts, championIds)]]
            : [];
        }),
      );
      return [patch, games];
    }),
  );
}

export function buildRecommendationDataset(
  drafts: HistoricalDraft[],
  additionalOpponentIds: string[] = [],
): RecommendationDataset {
  const championIds = championIdsInDrafts(drafts);
  const opponentIds = unique([...drafts.map((draft) => draft.opponentId), ...additionalOpponentIds]).sort();
  const populationByOpponent = Object.fromEntries(
    opponentIds.map((opponentId) => [
      opponentId,
      buildCompactEvidenceTable(drafts.filter((draft) => draft.opponentId === opponentId), championIds),
    ]),
  );
  const byOpponent = Object.fromEntries(
    opponentIds.map((opponentId) => {
      const opponentDrafts = drafts.filter((draft) => draft.opponentId === opponentId);
      const groups = seriesGroups(opponentDrafts);
      const datedGroups = groups
        .filter((group) => group.date)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      const recentIds = new Set(datedGroups.slice(-RECENT_SERIES_WINDOW).map((group) => group.id));
      const recentDrafts = opponentDrafts.filter((draft) => recentIds.has(seriesId(draft)));
      return [
        opponentId,
        {
          seriesCount: groups.length,
          recent: buildCompactEvidenceTable(recentDrafts, championIds),
          decayed: buildDecayedEvidence(opponentDrafts, championIds),
          opponentAll: buildCompactEvidenceTable(opponentDrafts, championIds),
          byPatch: Object.fromEntries(unique(opponentDrafts.map((draft) => draft.patch)).map((patch) => [
            patch,
            buildCompactEvidenceTable(opponentDrafts.filter((draft) => draft.patch === patch), championIds),
          ])),
          byGameIndex: Object.fromEntries(GAME_INDEXES.flatMap((gameIndex) => {
            const gameDrafts = opponentDrafts.filter((draft) => draft.seriesGameIndex === gameIndex);
            return gameDrafts.length ? [[gameIndex, buildCompactEvidenceTable(gameDrafts, championIds)]] : [];
          })),
          byPatchAndGame: buildOpponentCells(opponentDrafts, championIds),
        },
      ];
    }),
  );
  return { method: EVIDENCE_METHOD, populationByOpponent, byOpponent };
}

export function recommendationEvidenceFromDataset(
  dataset: RecommendationDataset,
  opponentId: string,
): RecommendationEvidence | null {
  const opponent = dataset.byOpponent[opponentId];
  if (!opponent) return null;
  const championIds = unique(
    Object.values(dataset.populationByOpponent).flatMap((table) => Object.keys(table.byChampion)),
  ).sort();
  const populationTables = Object.entries(dataset.populationByOpponent)
    .filter(([id]) => id !== opponentId)
    .map(([, table]) => table);
  return {
    method: dataset.method,
    opponentId,
    opponentSeriesCount: opponent.seriesCount,
    population: mergeCompactEvidenceTables(populationTables, championIds),
    recent: opponent.recent,
    decayed: opponent.decayed,
    opponentAll: opponent.opponentAll,
    byPatch: opponent.byPatch,
    byGameIndex: opponent.byGameIndex,
    byPatchAndGame: opponent.byPatchAndGame,
  };
}

export function materializeRecommendationEvidence(
  evidence: RecommendationEvidence,
): PreparedRecommendationEvidence {
  const population = materializeEvidenceTable(evidence.population);
  const recent = materializeEvidenceTable(evidence.recent);
  const opponentAll = materializeEvidenceTable(evidence.opponentAll);
  const byPatch = Object.fromEntries(Object.entries(evidence.byPatch).map(([patch, table]) => [
    patch,
    materializeEvidenceTable(table),
  ]));
  const byGameIndex = Object.fromEntries(Object.entries(evidence.byGameIndex).map(([gameIndex, table]) => [
    gameIndex,
    materializeEvidenceTable(table),
  ]));
  const byPatchAndGame: PreparedRecommendationEvidence["byPatchAndGame"] = {};
  for (const [patch, games] of Object.entries(evidence.byPatchAndGame)) {
    const preparedGames: Partial<Record<HistoricalDraft["seriesGameIndex"], EvidenceTable>> = {};
    for (const gameIndex of GAME_INDEXES) {
      const table = games[gameIndex];
      if (table) preparedGames[gameIndex] = materializeEvidenceTable(table);
    }
    byPatchAndGame[patch] = preparedGames;
  }
  return {
    method: evidence.method,
    opponentId: evidence.opponentId,
    opponentSeriesCount: evidence.opponentSeriesCount,
    population,
    recent,
    decayed: evidence.decayed,
    byPatchAndGame,
    opponentAll,
    byPatch,
    byGameIndex,
  };
}

/**
 * Creates aggregate evidence for the opponent plus a leave-one-opponent-out
 * C9 matchup prior. Picks use drafts where the champion was not spent entering
 * and survived both teams' first three bans; bans use drafts where it was not
 * spent entering. Later-phase ban order is not represented in HistoricalDraft,
 * so pick opportunities are explicitly defined at the first pick phase.
 */
export function buildRecommendationEvidence(
  drafts: HistoricalDraft[],
  opponentId: string,
): RecommendationEvidence {
  const dataset = buildRecommendationDataset(drafts, [opponentId]);
  const evidence = recommendationEvidenceFromDataset(dataset, opponentId);
  if (!evidence) throw new Error(`Could not build recommendation evidence for ${opponentId}.`);
  return evidence;
}