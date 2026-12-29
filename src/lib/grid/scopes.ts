import { isCloud9TeamName } from "./map";
import type { CorpusGame, CorpusTeamGame } from "./corpus";

export type HistoricalScopeId =
  | "head-to-head"
  | "opponent-all"
  | "cloud9-all"
  | "league";

export type GameBucket = "all" | "1" | "2" | "later";

export interface ScopeFilters {
  scope: HistoricalScopeId;
  opponentName: string;
  patch: string | "all";
  game: GameBucket;
  recentGames?: number;
}

export interface CountRow {
  championId: string;
  count: number;
  sampleSize: number;
}

export interface MacroChampionRow {
  championId: string;
  games: number;
  firstBlood: number;
  firstBloodSample: number;
  firstTower: number;
  firstTowerSample: number;
}

export interface HistoricalScopeView {
  scope: HistoricalScopeId;
  label: string;
  population: string;
  games: number;
  teamGames: number;
  dateRange: { from: string; to: string };
  patch: string | "all";
  game: GameBucket;
  wins: number;
  firstBlood: number;
  firstBloodSample: number;
  firstTower: number;
  firstTowerSample: number;
  firstVoidGrub: number;
  firstVoidGrubSample: number;
  jungleInferenceGames: number;
  topPicks: CountRow[];
  topBans: CountRow[];
  side: {
    blue: { games: number; firstBlood: number; firstBloodSample: number };
    red: { games: number; firstBlood: number; firstBloodSample: number };
  };
  gameSplit: {
    game1: { games: number; topBans: CountRow[] };
    later: { games: number; topBans: CountRow[] };
  };
  jungleMacro: MacroChampionRow[];
  notes: string[];
}

function teamMatchesOpponent(teamName: string, opponentName: string): boolean {
  const left = teamName.toLowerCase();
  const right = opponentName.toLowerCase();
  return left === right || left.includes(right) || right.includes(left);
}

function gameMatchesBucket(gameIndex: number, bucket: GameBucket): boolean {
  if (bucket === "all") return true;
  if (bucket === "1") return gameIndex === 1;
  if (bucket === "2") return gameIndex === 2;
  return gameIndex >= 3;
}

function rank(counts: Map<string, number>, sampleSize: number): CountRow[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([championId, count]) => ({ championId, count, sampleSize }));
}

function selectedTeamGames(games: CorpusGame[], filters: ScopeFilters): Array<{ game: CorpusGame; team: CorpusTeamGame }> {
  const rows: Array<{ game: CorpusGame; team: CorpusTeamGame }> = [];
  for (const game of games) {
    if (filters.patch !== "all" && game.patch !== filters.patch) continue;
    if (!gameMatchesBucket(game.gameIndex, filters.game)) continue;
    if (filters.scope === "league") {
      for (const team of game.teams) rows.push({ game, team });
      continue;
    }
    if (filters.scope === "cloud9-all") {
      const team = game.teams.find((candidate) => isCloud9TeamName(candidate.teamName));
      if (team) rows.push({ game, team });
      continue;
    }
    const opponent = game.teams.find((candidate) => teamMatchesOpponent(candidate.teamName, filters.opponentName));
    if (!opponent) continue;
    if (filters.scope === "head-to-head") {
      const versusCloud9 = game.teams.some((candidate) => isCloud9TeamName(candidate.teamName));
      if (!versusCloud9) continue;
    }
    rows.push({ game, team: opponent });
  }
  rows.sort((a, b) => a.game.date.localeCompare(b.game.date) || a.game.seriesKey.localeCompare(b.game.seriesKey) || a.game.gameIndex - b.game.gameIndex);
  if (filters.recentGames && filters.recentGames > 0) return rows.slice(-filters.recentGames);
  return rows;
}

function scopeLabel(filters: ScopeFilters): { label: string; population: string } {
  if (filters.scope === "head-to-head") {
    return {
      label: `${filters.opponentName} versus Cloud9`,
      population: "Only games between the selected opponent and Cloud9.",
    };
  }
  if (filters.scope === "opponent-all") {
    return {
      label: `${filters.opponentName} versus all local teams`,
      population: "Every local game played by the selected opponent. Cloud9 games are included and are not a separate sample.",
    };
  }
  if (filters.scope === "cloud9-all") {
    return {
      label: "Cloud9 versus all local teams",
      population: "Every local Cloud9 game. This is self-scouting, not opponent scouting.",
    };
  }
  return {
    label: "League team-games",
    population: "Each eligible game contributes two team records. This is a league baseline, not an opponent sample.",
  };
}

export function buildHistoricalScopeView(games: CorpusGame[], filters: ScopeFilters): HistoricalScopeView {
  const rows = selectedTeamGames(games, filters);
  const picks = new Map<string, number>();
  const bans = new Map<string, number>();
  const game1Bans = new Map<string, number>();
  const laterBans = new Map<string, number>();
  const jungle = new Map<string, MacroChampionRow>();
  let wins = 0;
  let firstBlood = 0;
  let firstBloodSample = 0;
  let firstTower = 0;
  let firstTowerSample = 0;
  let firstVoidGrub = 0;
  let firstVoidGrubSample = 0;
  let jungleInferenceGames = 0;
  let game1 = 0;
  let later = 0;
  const side = {
    blue: { games: 0, firstBlood: 0, firstBloodSample: 0 },
    red: { games: 0, firstBlood: 0, firstBloodSample: 0 },
  };
  const dates = rows.map((row) => row.game.date).filter((date) => date && date !== "unknown").sort();

  for (const { game, team } of rows) {
    if (team.won) wins += 1;
    for (const championId of team.picks) picks.set(championId, (picks.get(championId) ?? 0) + 1);
    for (const championId of team.bans) bans.set(championId, (bans.get(championId) ?? 0) + 1);
    if (game.gameIndex === 1) {
      game1 += 1;
      for (const championId of team.bans) game1Bans.set(championId, (game1Bans.get(championId) ?? 0) + 1);
    } else if (game.gameIndex >= 3) {
      later += 1;
      for (const championId of team.bans) laterBans.set(championId, (laterBans.get(championId) ?? 0) + 1);
    }
    const sideBucket = team.side === "red" ? side.red : side.blue;
    sideBucket.games += 1;
    if (team.firstKill !== null) {
      firstBloodSample += 1;
      sideBucket.firstBloodSample += 1;
      if (team.firstKill) {
        firstBlood += 1;
        sideBucket.firstBlood += 1;
      }
    }
    if (team.firstTower !== null && team.firstTower !== undefined) {
      firstTowerSample += 1;
      if (team.firstTower) firstTower += 1;
    }
    if (team.firstVoidGrub !== null && team.firstVoidGrub !== undefined) {
      firstVoidGrubSample += 1;
      if (team.firstVoidGrub) firstVoidGrub += 1;
    }
    if (team.jungleChampionId) {
      jungleInferenceGames += 1;
      const current = jungle.get(team.jungleChampionId) ?? {
        championId: team.jungleChampionId,
        games: 0,
        firstBlood: 0,
        firstBloodSample: 0,
        firstTower: 0,
        firstTowerSample: 0,
      };
      current.games += 1;
      if (team.firstKill !== null) {
        current.firstBloodSample += 1;
        if (team.firstKill) current.firstBlood += 1;
      }
      if (team.firstTower !== null && team.firstTower !== undefined) {
        current.firstTowerSample += 1;
        if (team.firstTower) current.firstTower += 1;
      }
      jungle.set(team.jungleChampionId, current);
    }
  }

  const uniqueGames = new Set(rows.map((row) => `${row.game.seriesKey}:${row.game.gameIndex}`)).size;
  const named = scopeLabel(filters);
  const notes = [
    named.population,
    "Counts are descriptive historical frequencies. They are not a prediction and not a win probability.",
    "Jungle champions are inferred from the neutral-minion gap in the end state. GRID has no role column in this feed.",
    "First-dragon control is omitted because the available completedFirst flags are not exclusive.",
    "End-state coordinates are a single position, not a path, so no heatmap is shown.",
  ];
  if (filters.scope === "opponent-all") {
    notes.push("Use the head-to-head scope when the question is specifically Cloud9 versus this opponent.");
  }

  return {
    scope: filters.scope,
    label: named.label,
    population: named.population,
    games: uniqueGames,
    teamGames: rows.length,
    dateRange: { from: dates[0] ?? "", to: dates.at(-1) ?? "" },
    patch: filters.patch,
    game: filters.game,
    wins,
    firstBlood,
    firstBloodSample,
    firstTower,
    firstTowerSample,
    firstVoidGrub,
    firstVoidGrubSample,
    jungleInferenceGames,
    topPicks: rank(picks, rows.length),
    topBans: rank(bans, rows.length),
    side,
    gameSplit: {
      game1: { games: game1, topBans: rank(game1Bans, game1) },
      later: { games: later, topBans: rank(laterBans, later) },
    },
    jungleMacro: [...jungle.values()]
      .filter((row) => row.games >= 8)
      .sort((a, b) => b.games - a.games || a.championId.localeCompare(b.championId))
      .slice(0, 6),
    notes,
  };
}
