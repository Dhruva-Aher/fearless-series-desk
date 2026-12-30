/**
 * Chronological check of the browser ban watchlist on the authorized local
 * league cache. Inputs are a proxy: the opponent's ban counts over all earlier
 * league games (the app only publishes C9-vs-opponent aggregates) and, for the
 * series variant, the opponent's actual earlier bans in the same series.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { opponentBanWatchlist } from "../src/lib/analytics/ban-watchlist";
import type { RawLeagueGame } from "../src/lib/analytics/phase1-ban-eval";
import type { SeriesState } from "../src/lib/types";

const file = [".local-cache/league-games.json", "../fearless-product/.local-cache/league-games.json"]
  .map((candidate) => path.resolve(process.cwd(), candidate))
  .find((candidate) => existsSync(candidate));
if (!file) {
  console.error("Authorized local league-games.json not found.");
  process.exit(1);
}

const bySeries = new Map<string, Array<RawLeagueGame & { phaseOne: Map<string, string[]> }>>();
for (const game of JSON.parse(readFileSync(file, "utf8")) as RawLeagueGame[]) {
  if (!game.draftOrderAvailable || game.teams.length !== 2) continue;
  const phaseOne = new Map<string, string[]>();
  for (const action of game.actions ?? []) {
    if (action.order > 6 || action.type !== "ban") continue;
    phaseOne.set(action.teamName, [...(phaseOne.get(action.teamName) ?? []), action.championId]);
  }
  if (phaseOne.size !== 2 || [...phaseOne.values()].some((ids) => ids.length !== 3)) continue;
  bySeries.set(game.seriesKey, [...(bySeries.get(game.seriesKey) ?? []), { ...game, phaseOne }]);
}
const series = [...bySeries.values()]
  .map((games) => ({
    games: games.sort((a, b) => a.gameIndex - b.gameIndex),
    start: games.map((g) => g.date).sort()[0],
    end: games.map((g) => g.date).sort().at(-1)!,
  }))
  .sort((a, b) => a.start.localeCompare(b.start));

for (const year of ["2025", "2026"]) {
  const totals = { history: 0, series: 0 };
  let rows = 0;
  for (const current of series.filter((s) => s.start.startsWith(year))) {
    const past = series.filter((s) => s.end < current.start);
    for (const game of current.games) {
      const earlier = current.games.filter((g) => g.gameIndex < game.gameIndex);
      if (earlier.length === 0) continue;
      for (const team of game.teams) {
        const counts = new Map<string, number>();
        let sampleSize = 0;
        for (const match of past.flatMap((s) => s.games)) {
          for (const side of match.teams) {
            if (side.teamName !== team.teamName) continue;
            sampleSize += 1;
            for (const id of side.bans) counts.set(id, (counts.get(id) ?? 0) + 1);
          }
        }
        const topBans = [...counts]
          .filter(([, count]) => count >= 5)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 8)
          .map(([championId, count]) => ({ championId, count, sampleSize }));
        const state = (observed: boolean) => ({
          games: earlier.map((g) => ({
            gameIndex: g.gameIndex,
            plannedPicks: g.teams.flatMap((t) => t.picks),
            opponentPicks: [],
            priorityBans: [],
            opponentBans: observed ? g.teams.find((t) => t.teamName === team.teamName)?.bans ?? [] : [],
          })),
        }) as unknown as SeriesState;
        const actual = game.phaseOne.get(team.teamName) ?? [];
        const coverage = (observed: boolean) => {
          const listed = opponentBanWatchlist(state(observed), game.gameIndex as 1 | 2 | 3 | 4 | 5, { topBans })
            .entries.map((e) => e.championId);
          return actual.filter((id) => listed.includes(id)).length / 3;
        };
        totals.history += coverage(false);
        totals.series += coverage(true);
        rows += 1;
      }
    }
  }
  console.log(
    `${year} games 2–5, n=${rows}: history only ${((100 * totals.history) / rows).toFixed(2)}%, `
    + `with observed series bans ${((100 * totals.series) / rows).toFixed(2)}%`,
  );
}
