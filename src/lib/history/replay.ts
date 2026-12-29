import { championName } from "@/lib/data/champions";
import type { CorpusGame } from "@/lib/grid/corpus";
import { isCloud9TeamName } from "@/lib/grid/map";

export interface ReplayTendency {
  championId: string;
  count: number;
  sampleSize: number;
}

export interface HistoricalReplayView {
  seriesKey: string;
  stopAfter: number;
  granularity: "draft-action" | "game";
  spentChampionIds: string[];
  remainingHint: string;
  earlierOpponentBans: ReplayTendency[];
  earlierOpponentPicks: ReplayTendency[];
  predictedNextBans: ReplayTendency[];
  visibleGames: Array<{
    gameIndex: number;
    date: string;
    patch: string;
    teams: Array<{ teamName: string; side: string; bans: string[]; picks: string[]; firstKill: boolean | null }>;
    actions: CorpusGame["actions"];
  }>;
  withheldLaterGames: number;
  nextGamePredictionNote: string;
}

function teamOf(game: CorpusGame, cloud9: boolean) {
  return game.teams.find((team) => isCloud9TeamName(team.teamName) === cloud9) ?? null;
}

function rank(counts: Map<string, number>, sampleSize: number): ReplayTendency[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([championId, count]) => ({ championId, count, sampleSize }));
}

function addCounts(target: Map<string, number>, ids: readonly string[]) {
  for (const id of ids) target.set(id, (target.get(id) ?? 0) + 1);
}

/**
 * Reconstruct a historical decision point using only games at or before stopAfter
 * in this series, plus earlier-dated games for the same opponent.
 * Same-day games from other series are excluded because reliable ordering is unavailable.
 */
export function buildHistoricalReplay(input: {
  seriesGames: CorpusGame[];
  leagueGames: CorpusGame[];
  stopAfter: number;
}): HistoricalReplayView {
  const seriesGames = [...input.seriesGames].sort((a, b) => a.gameIndex - b.gameIndex);
  const stopAfter = Math.max(0, input.stopAfter);
  const visible = seriesGames.filter((game) => game.gameIndex <= stopAfter);
  const hidden = seriesGames.filter((game) => game.gameIndex > stopAfter);
  const anchor = visible.at(-1) ?? seriesGames[0];
  const opponentName = anchor ? teamOf(anchor, false)?.teamName ?? "" : "";
  const seriesDate = anchor?.date ?? "";

  const spent = new Set<string>();
  for (const game of visible) {
    for (const team of game.teams) {
      for (const championId of team.picks) spent.add(championId);
    }
  }

  const earlierSeriesGames = input.leagueGames.filter((game) => {
    if (game.seriesKey === anchor?.seriesKey) return false;
    if (!opponentName) return false;
    if (!game.teams.some((team) => team.teamName === opponentName)) return false;
    if (!seriesDate || seriesDate === "unknown" || game.date === "unknown") return false;
    return game.date < seriesDate;
  });

  const banCounts = new Map<string, number>();
  const pickCounts = new Map<string, number>();
  const history = [...earlierSeriesGames, ...visible];
  for (const game of history) {
    const opponent = game.teams.find((team) => team.teamName === opponentName);
    if (!opponent) continue;
    addCounts(banCounts, opponent.bans);
    addCounts(pickCounts, opponent.picks);
  }

  const sampleSize = history.filter((game) => game.teams.some((team) => team.teamName === opponentName)).length;
  const predictedNextBans = rank(banCounts, sampleSize).filter((row) => !spent.has(row.championId));

  return {
    seriesKey: anchor?.seriesKey ?? "",
    stopAfter,
    granularity: seriesGames.every((game) => game.draftOrderAvailable) ? "draft-action" : "game",
    spentChampionIds: [...spent].sort((a, b) => a.localeCompare(b)),
    remainingHint: `${spent.size} champions were picked in the visible games. Bans did not spend champions.`,
    earlierOpponentBans: rank(banCounts, sampleSize),
    earlierOpponentPicks: rank(pickCounts, sampleSize),
    predictedNextBans,
    visibleGames: visible.map((game) => ({
      gameIndex: game.gameIndex,
      date: game.date,
      patch: game.patch,
      teams: game.teams.map((team) => ({
        teamName: team.teamName,
        side: team.side,
        bans: team.bans,
        picks: team.picks,
        firstKill: team.firstKill,
      })),
      actions: game.draftOrderAvailable ? game.actions : [],
    })),
    withheldLaterGames: hidden.length,
    nextGamePredictionNote: hidden.length === 0
      ? "No later game remains in this series."
      : `Next-game ban ranks use only ${sampleSize} earlier opponent games available at this stop. They are historical frequencies, not a prediction that the ban will happen. Example label: ${predictedNextBans[0] ? championName(predictedNextBans[0].championId) : "none"}.`,
  };
}

export function revealLaterGames(seriesGames: CorpusGame[], stopAfter: number) {
  return [...seriesGames]
    .filter((game) => game.gameIndex > stopAfter)
    .sort((a, b) => a.gameIndex - b.gameIndex)
    .map((game) => ({
      gameIndex: game.gameIndex,
      teams: game.teams.map((team) => ({
        teamName: team.teamName,
        picks: team.picks,
        bans: team.bans,
        won: team.won,
      })),
    }));
}
