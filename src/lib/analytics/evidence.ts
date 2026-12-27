import type { HistoricalDraft } from "@/lib/types";

export const EVIDENCE_METHOD = "fearless-opportunity-counts-v1";
export const BANS_BEFORE_FIRST_PICK_PER_SIDE = 3;
const GAME_INDEXES = [1, 2, 3, 4, 5] as const;

export interface OpportunityCount {
  count: number;
  opportunities: number;
  rawCount: number;
  rawOpportunities: number;
}

export interface ChampionEvidence {
  picks: OpportunityCount;
  bans: OpportunityCount;
}

export interface EvidenceTable {
  draftCount: number;
  dateRange: { from: string; to: string };
  byChampion: Record<string, ChampionEvidence>;
}

export type CompactChampionCounts = readonly number[];
type CompactChampionTuple = readonly [number, number, number, number];

export interface CompactEvidenceTable {
  draftCount: number;
  dateRange: EvidenceTable["dateRange"];
  byChampion: Record<string, CompactChampionCounts>;
}

export interface RecommendationEvidence {
  method: string;
  opponentId: string;
  population: CompactEvidenceTable;
  byPatchAndGame: Record<
    string,
    Partial<Record<HistoricalDraft["seriesGameIndex"], CompactEvidenceTable>>
  >;
}

export interface PreparedRecommendationEvidence {
  method: string;
  opponentId: string;
  population: EvidenceTable;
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
): CompactChampionTuple {
  if (!Number.isSafeInteger(draftCount) || draftCount < 0 || counts.length !== 4) {
    throw new RangeError(`Invalid compact evidence shape for ${championId}.`);
  }
  const [pickCount, pickUnavailable, banCount, banUnavailable] = counts;
  if (
    pickCount === undefined || pickUnavailable === undefined ||
    banCount === undefined || banUnavailable === undefined ||
    ![pickCount, pickUnavailable, banCount, banUnavailable].every(
      (value) => Number.isSafeInteger(value) && value >= 0 && value <= draftCount,
    ) ||
    pickCount > draftCount - pickUnavailable ||
    banCount > draftCount - banUnavailable
  ) {
    throw new RangeError(`Invalid compact opportunity counts for ${championId}.`);
  }
  return [pickCount, pickUnavailable, banCount, banUnavailable] as const;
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

  for (const championId of championIds) {
    let pickCount = 0;
    let pickOpportunities = 0;
    let banCount = 0;
    let banOpportunities = 0;

    for (const draft of drafts) {
      if (draft.opponentPicks.includes(championId)) pickCount += 1;
      if (draft.opponentBans.includes(championId)) banCount += 1;
      if (pickAvailable(draft, championId)) pickOpportunities += 1;
      if (banAvailable(draft, championId)) banOpportunities += 1;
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
      },
      bans: {
        count: banCount,
        opportunities: banOpportunities,
        rawCount: banCount,
        rawOpportunities: drafts.length,
      },
    };
  }

  return { draftCount: drafts.length, dateRange: dateRange(drafts), byChampion };
}

export function compactEvidenceTable(table: EvidenceTable): CompactEvidenceTable {
  return {
    draftCount: table.draftCount,
    dateRange: table.dateRange,
    byChampion: Object.fromEntries(
      Object.entries(table.byChampion).map(([championId, evidence]) => [
        championId,
        [
          evidence.picks.count,
          table.draftCount - evidence.picks.opportunities,
          evidence.bans.count,
          table.draftCount - evidence.bans.opportunities,
        ] as const,
      ]),
    ),
  };
}

export function materializeEvidenceTable(table: CompactEvidenceTable): EvidenceTable {
  return {
    draftCount: table.draftCount,
    dateRange: table.dateRange,
    byChampion: Object.fromEntries(
      Object.entries(table.byChampion).map(([championId, counts]) => {
        const [pickCount, pickUnavailable, banCount, banUnavailable] =
          validatedCompactCounts(championId, counts, table.draftCount);
        return [
          championId,
          {
            picks: {
              count: pickCount,
              opportunities: table.draftCount - pickUnavailable,
              rawCount: pickCount,
              rawOpportunities: table.draftCount,
            },
            bans: {
              count: banCount,
              opportunities: table.draftCount - banUnavailable,
              rawCount: banCount,
              rawOpportunities: table.draftCount,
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
            },
            bans: {
              count: total.bans.count + (evidence?.bans.count ?? 0),
              opportunities: total.bans.opportunities + (evidence?.bans.opportunities ?? 0),
              rawCount: total.bans.rawCount + (evidence?.bans.rawCount ?? 0),
              rawOpportunities: total.bans.rawOpportunities + (evidence?.bans.rawOpportunities ?? 0),
            },
          };
        },
        {
          picks: { count: 0, opportunities: 0, rawCount: 0, rawOpportunities: 0 },
          bans: { count: 0, opportunities: 0, rawCount: 0, rawOpportunities: 0 },
        },
      );
      return [championId, merged];
    }),
  );
  return {
    draftCount: tables.reduce((total, table) => total + table.draftCount, 0),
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
    for (const table of tables) {
      const counts = validatedCompactCounts(
        championId,
        table.byChampion[championId] ?? [0, 0, 0, 0],
        table.draftCount,
      );
      pickCount += counts[0];
      pickUnavailable += counts[1];
      banCount += counts[2];
      banUnavailable += counts[3];
    }
    byChampion[championId] = [pickCount, pickUnavailable, banCount, banUnavailable];
  }
  return {
    draftCount: tables.reduce((total, table) => total + table.draftCount, 0),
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
    opponentIds.map((opponentId) => [
      opponentId,
      {
        byPatchAndGame: buildOpponentCells(
          drafts.filter((draft) => draft.opponentId === opponentId),
          championIds,
        ),
      },
    ]),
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
    population: mergeCompactEvidenceTables(populationTables, championIds),
    byPatchAndGame: opponent.byPatchAndGame,
  };
}

export function materializeRecommendationEvidence(
  evidence: RecommendationEvidence,
): PreparedRecommendationEvidence {
  const population = materializeEvidenceTable(evidence.population);
  const byPatchAndGame: PreparedRecommendationEvidence["byPatchAndGame"] = {};
  for (const [patch, games] of Object.entries(evidence.byPatchAndGame)) {
    const preparedGames: Partial<Record<HistoricalDraft["seriesGameIndex"], EvidenceTable>> = {};
    for (const gameIndex of GAME_INDEXES) {
      const table = games[gameIndex];
      if (table) preparedGames[gameIndex] = materializeEvidenceTable(table);
    }
    byPatchAndGame[patch] = preparedGames;
  }
  const championIds = unique([
    ...Object.keys(population.byChampion),
    ...Object.values(byPatchAndGame).flatMap((games) =>
      Object.values(games).flatMap((table) => table ? Object.keys(table.byChampion) : []),
    ),
  ]).sort();
  const patches = Object.keys(byPatchAndGame);
  const byPatch = Object.fromEntries(
    patches.map((patch) => [
      patch,
      mergeEvidenceTables(
        Object.values(byPatchAndGame[patch]).filter((table): table is EvidenceTable => table !== undefined),
        championIds,
      ),
    ]),
  );
  const byGameIndex = Object.fromEntries(
    GAME_INDEXES.map((gameIndex) => [
      gameIndex,
      mergeEvidenceTables(
        patches.flatMap((patch) => {
          const table = byPatchAndGame[patch][gameIndex];
          return table ? [table] : [];
        }),
        championIds,
      ),
    ]),
  );
  const opponentCells = patches.flatMap((patch) =>
    Object.values(byPatchAndGame[patch]).filter(
      (table): table is EvidenceTable => table !== undefined,
    ),
  );
  return {
    method: evidence.method,
    opponentId: evidence.opponentId,
    population,
    byPatchAndGame,
    opponentAll: mergeEvidenceTables(opponentCells, championIds),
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