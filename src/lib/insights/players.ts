import type { CompetitiveRole } from "@/lib/types";
import type {
  GridPlayerGameRecord,
  PlayerRoleSource,
  PlayerTeam,
} from "@/lib/grid/players";

export interface PlayerChampionFrequency {
  championId: string;
  games: number;
  seriesCount: number;
  game1: number;
  later: number;
  lastPatch: string;
  roleEvidence: Array<{
    role: CompetitiveRole;
    games: number;
    seriesCount: number;
    boxScoreGames: number;
    championInferredGames: number;
  }>;
}

export interface PlayerReplacementFrequency {
  championId: string;
  games: number;
  seriesCount: number;
}

export interface PlayerProfile {
  name: string;
  games: number;
  seriesCount: number;
  lastSeen: string;
  currentRoster: boolean | null;
  primaryRole: CompetitiveRole | null;
  roleSource: PlayerRoleSource;
  roleAgreement: { matches: number; sampleSize: number };
  classifiedGames: number;
  concentration: { topThreeGames: number; sampleSize: number };
  champions: PlayerChampionFrequency[];
  replacementWhenUnavailable: {
    primaryChampionId: string;
    opportunities: number;
    replacements: PlayerReplacementFrequency[];
  } | null;
}

export interface PlayerIntelligence {
  source: "local-grid-feed";
  byPatch: Record<string, {
    opponentPlayers: PlayerProfile[];
    c9Players: PlayerProfile[];
    opponentGameRows: number;
    c9GameRows: number;
  }>;
  coverage: {
    expectedPlayerGames: number;
    matchedPlayerGames: number;
    gamesWithPlayerData: number;
    roleSources: { boxScore: number; championInferred: number; unknown: number };
  };
}

function uniqueRows(rows: GridPlayerGameRecord[]): GridPlayerGameRecord[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = `${row.playerId}:${row.seriesId}:${row.gameIndex}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function latestFirst(a: GridPlayerGameRecord, b: GridPlayerGameRecord): number {
  return b.date.localeCompare(a.date) || b.gameIndex - a.gameIndex || a.seriesId.localeCompare(b.seriesId);
}

function championCounts(rows: GridPlayerGameRecord[]): PlayerChampionFrequency[] {
  const grouped = new Map<string, GridPlayerGameRecord[]>();
  for (const row of rows) {
    const current = grouped.get(row.championId) ?? [];
    current.push(row);
    grouped.set(row.championId, current);
  }

  return Array.from(grouped, ([championId, games]) => ({
    championId,
    games: games.length,
    seriesCount: new Set(games.map((game) => game.seriesId)).size,
    game1: games.filter((game) => game.gameIndex === 1).length,
    later: games.filter((game) => game.gameIndex > 1).length,
    lastPatch: [...games].sort(latestFirst)[0]?.patch ?? "unknown",
    roleEvidence: Array.from(
      games.reduce((counts, game) => {
        if (!game.role) return counts;
        const current = counts.get(game.role) ?? {
          games: 0,
          seriesIds: new Set<string>(),
          boxScoreGames: 0,
          championInferredGames: 0,
        };
        current.games += 1;
        current.seriesIds.add(game.seriesId);
        if (game.roleSource === "box-score") current.boxScoreGames += 1;
        if (game.roleSource === "champion-inferred") current.championInferredGames += 1;
        counts.set(game.role, current);
        return counts;
      }, new Map<CompetitiveRole, {
        games: number;
        seriesIds: Set<string>;
        boxScoreGames: number;
        championInferredGames: number;
      }>()).entries(),
    )
      .map(([role, counts]) => ({
        role,
        games: counts.games,
        seriesCount: counts.seriesIds.size,
        boxScoreGames: counts.boxScoreGames,
        championInferredGames: counts.championInferredGames,
      }))
      .sort((a, b) => b.games - a.games || a.role.localeCompare(b.role)),
  })).sort(
    (a, b) => b.games - a.games || b.seriesCount - a.seriesCount || a.championId.localeCompare(b.championId),
  );
}

function roleSummary(rows: GridPlayerGameRecord[]): Pick<
  PlayerProfile,
  "primaryRole" | "roleSource" | "roleAgreement" | "classifiedGames"
> {
  const known = rows.filter((row): row is GridPlayerGameRecord & { role: CompetitiveRole } => row.role !== null);
  const roleCounts = new Map<CompetitiveRole, number>();
  const sourceCounts = new Map<CompetitiveRole, Map<PlayerRoleSource, number>>();
  for (const row of known) {
    roleCounts.set(row.role, (roleCounts.get(row.role) ?? 0) + 1);
    const sources = sourceCounts.get(row.role) ?? new Map<PlayerRoleSource, number>();
    sources.set(row.roleSource, (sources.get(row.roleSource) ?? 0) + 1);
    sourceCounts.set(row.role, sources);
  }

  const sortedRoles = Array.from(roleCounts).sort(
    ([roleA, countA], [roleB, countB]) => countB - countA || roleA.localeCompare(roleB),
  );
  const topCount = sortedRoles[0]?.[1] ?? 0;
  const uniqueWinner = sortedRoles.length > 0 && sortedRoles[1]?.[1] !== topCount;
  const primaryRole = uniqueWinner ? sortedRoles[0][0] : null;
  const sources = primaryRole ? Array.from(sourceCounts.get(primaryRole) ?? []) : [];
  const sourceWinner = sources.sort(
    ([sourceA, countA], [sourceB, countB]) => countB - countA || sourceA.localeCompare(sourceB),
  );
  const roleSource = primaryRole && sourceWinner[0]?.[1] !== sourceWinner[1]?.[1]
    ? sourceWinner[0]?.[0] ?? "unknown"
    : "unknown";

  return {
    primaryRole,
    roleSource,
    roleAgreement: { matches: primaryRole ? topCount : 0, sampleSize: known.length },
    classifiedGames: known.length,
  };
}

function replacementSummary(
  rows: GridPlayerGameRecord[],
  primaryChampionId: string | undefined,
): PlayerProfile["replacementWhenUnavailable"] {
  if (!primaryChampionId) return null;
  const opportunities = rows.filter((row) => row.unavailableBeforePick.includes(primaryChampionId));
  const replacements = new Map<string, GridPlayerGameRecord[]>();
  for (const row of opportunities) {
    if (row.championId === primaryChampionId) continue;
    const current = replacements.get(row.championId) ?? [];
    current.push(row);
    replacements.set(row.championId, current);
  }

  return {
    primaryChampionId,
    opportunities: opportunities.length,
    replacements: Array.from(replacements, ([championId, games]) => ({
      championId,
      games: games.length,
      seriesCount: new Set(games.map((game) => game.seriesId)).size,
    })).sort((a, b) => b.games - a.games || a.championId.localeCompare(b.championId)),
  };
}

function toProfile(rows: GridPlayerGameRecord[], currentRoster: boolean | null): PlayerProfile {
  const games = uniqueRows(rows).sort(latestFirst);
  const champions = championCounts(games);
  const role = roleSummary(games);
  return {
    name: games[0]?.playerName ?? "Unknown player",
    games: games.length,
    seriesCount: new Set(games.map((game) => game.seriesId)).size,
    lastSeen: games[0]?.date ?? "unknown",
    currentRoster,
    ...role,
    concentration: {
      topThreeGames: champions.slice(0, 3).reduce((total, entry) => total + entry.games, 0),
      sampleSize: games.length,
    },
    champions,
    replacementWhenUnavailable: replacementSummary(games, champions[0]?.championId),
  };
}

/** Return aggregate scouting profiles; the GRID player identifier is never serialized. */
export function buildPlayerProfiles(
  records: GridPlayerGameRecord[],
  team: PlayerTeam,
): PlayerProfile[] {
  const teamRows = uniqueRows(records.filter((row) => row.team === team));
  const latestGameByKey = new Map<string, { timestamp: string; playerIds: Set<string> }>();
  for (const row of teamRows) {
    const key = `${row.seriesId}-g${row.gameIndex}`;
    const current = latestGameByKey.get(key) ?? {
      timestamp: row.gameTimestamp || `${row.date}T00:00:00Z`,
      playerIds: new Set<string>(),
    };
    current.playerIds.add(row.playerId);
    latestGameByKey.set(key, current);
  }
  const latestTimestamp = Array.from(latestGameByKey.values()).reduce(
    (latest, game) => (game.timestamp > latest ? game.timestamp : latest),
    "",
  );
  const latestGames = Array.from(latestGameByKey.entries()).filter(
    ([, game]) => game.timestamp === latestTimestamp,
  );
  const latestRosterIds = latestGames.length === 1 ? latestGames[0][1].playerIds : null;
  const grouped = new Map<string, GridPlayerGameRecord[]>();
  for (const row of teamRows) {
    const current = grouped.get(row.playerId) ?? [];
    current.push(row);
    grouped.set(row.playerId, current);
  }
  return Array.from(grouped.values())
    .map((rows) => toProfile(rows, latestRosterIds?.has(rows[0]?.playerId ?? "") ?? null))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface RemainingObservedOptions {
  name: string;
  role: CompetitiveRole | null;
  observedChampionIds: string[];
  remainingChampionIds: string[];
}

/** Observed champions still unspent. Frequency is not a mastery rating. */
export function remainingObservedOptions(
  profiles: readonly PlayerProfile[],
  unavailableChampionIds: readonly string[],
): RemainingObservedOptions[] {
  const blocked = new Set(unavailableChampionIds);
  return profiles
    .filter((profile) => profile.currentRoster !== false)
    .map((profile) => {
      const observedChampionIds = profile.champions.map((champion) => champion.championId);
      return {
        name: profile.name,
        role: profile.primaryRole,
        observedChampionIds,
        remainingChampionIds: observedChampionIds.filter((championId) => !blocked.has(championId)),
      };
    })
    .sort(
      (left, right) =>
        left.remainingChampionIds.length - right.remainingChampionIds.length || left.name.localeCompare(right.name),
    );
}

export function sharedObservedChampions(profiles: readonly PlayerProfile[]): Array<{
  championId: string;
  playerNames: string[];
}> {
  const owners = new Map<string, string[]>();
  for (const profile of profiles.filter((entry) => entry.currentRoster !== false)) {
    for (const champion of profile.champions) {
      const names = owners.get(champion.championId) ?? [];
      if (!names.includes(profile.name)) names.push(profile.name);
      owners.set(champion.championId, names);
    }
  }
  return Array.from(owners, ([championId, playerNames]) => ({ championId, playerNames }))
    .filter((entry) => entry.playerNames.length > 1)
    .sort((left, right) => right.playerNames.length - left.playerNames.length || left.championId.localeCompare(right.championId));
}

/** Local-only aggregate for the scouting API; raw GRID rows and identifiers stay server-side. */
export function buildPlayerIntelligence(
  records: GridPlayerGameRecord[],
  totalGames: number,
  opponentId: string,
): PlayerIntelligence {
  const patches = [
    "all",
    ...Array.from(new Set(records.map((record) => record.patch).filter((patch) => patch !== "unknown")))
      .sort((a, b) => a.localeCompare(b)),
  ];
  const byPatch = Object.fromEntries(
    patches.map((patch) => {
      const scoped = patch === "all" ? records : records.filter((record) => record.patch === patch);
      const opponentRows = scoped.filter(
        (record) => record.team === "opponent" && record.opponentId === opponentId,
      );
      const c9Rows = scoped.filter((record) => record.team === "c9");
      return [
        patch,
        {
          opponentPlayers: buildPlayerProfiles(opponentRows, "opponent"),
          c9Players: buildPlayerProfiles(c9Rows, "c9"),
          opponentGameRows: opponentRows.length,
          c9GameRows: c9Rows.length,
        },
      ];
    }),
  );
  const gamesWithPlayerData = new Set(
    records.map((record) => `${record.seriesId}-g${record.gameIndex}`),
  ).size;

  return {
    source: "local-grid-feed",
    byPatch,
    coverage: {
      expectedPlayerGames: totalGames * 10,
      matchedPlayerGames: records.length,
      gamesWithPlayerData,
      roleSources: {
        boxScore: records.filter((record) => record.roleSource === "box-score").length,
        championInferred: records.filter((record) => record.roleSource === "champion-inferred").length,
        unknown: records.filter((record) => record.roleSource === "unknown").length,
      },
    },
  };
}