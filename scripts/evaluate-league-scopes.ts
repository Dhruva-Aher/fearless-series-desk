import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { CorpusGame } from "../src/lib/grid/corpus";
import { buildHistoricalScopeView } from "../src/lib/grid/scopes";

interface RankHit {
  decisions: number;
  bansCovered: number;
  banSlots: number;
  top1InBanSet: number;
}

function empty(): RankHit {
  return { decisions: 0, bansCovered: 0, banSlots: 0, top1InBanSet: 0 };
}

function rankBans(counts: Map<string, number>): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([championId]) => championId);
}

function add(counts: Map<string, number>, ids: readonly string[]) {
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
}

function score(hit: RankHit, predicted: string[], actual: string[]) {
  hit.decisions += 1;
  hit.banSlots += actual.length;
  hit.bansCovered += actual.filter((id) => predicted.includes(id)).length;
  if (predicted[0] && actual.includes(predicted[0])) hit.top1InBanSet += 1;
}

function rate(hit: RankHit) {
  return {
    decisions: hit.decisions,
    banCoverage: hit.banSlots === 0 ? null : hit.bansCovered / hit.banSlots,
    top1InBanSet: hit.decisions === 0 ? null : hit.top1InBanSet / hit.decisions,
  };
}

function main() {
  const cache = path.join(process.cwd(), ".local-cache", "league-games.json");
  if (!existsSync(cache)) {
    throw new Error("Local corpus is missing. Run npm run corpus:build.");
  }
  const games = JSON.parse(readFileSync(cache, "utf8")) as CorpusGame[];
  const dated = games.filter((game) => game.date && game.date !== "unknown");
  const seriesDates = [...new Map(dated.map((game) => [game.seriesKey, game.date])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  const warmup = Math.floor(seriesDates.length * 0.4);
  const warmupKeys = new Set(seriesDates.slice(0, warmup).map(([key]) => key));
  const warmupEnd = seriesDates[warmup - 1]?.[1] ?? "";

  const global = empty();
  const team = empty();
  const recent = empty();
  const globalCounts = new Map<string, number>();
  const teamCounts = new Map<string, Map<string, number>>();
  const teamRecent = new Map<string, string[][]>();

  const ordered = [...dated].sort((a, b) => a.date.localeCompare(b.date) || a.seriesKey.localeCompare(b.seriesKey) || a.gameIndex - b.gameIndex);
  for (const game of ordered) {
    const evaluating = !warmupKeys.has(game.seriesKey) && game.date > warmupEnd;
    for (const side of game.teams) {
      if (side.bans.length !== 5) continue;
      if (evaluating) {
        score(global, rankBans(globalCounts), side.bans);
        score(team, rankBans(teamCounts.get(side.teamName) ?? new Map()), side.bans);
        const recentBans = (teamRecent.get(side.teamName) ?? []).slice(-15).flat();
        const recentCounts = new Map<string, number>();
        add(recentCounts, recentBans);
        score(recent, rankBans(recentCounts), side.bans);
      }
    }
    if (game.date <= warmupEnd) {
      for (const side of game.teams) {
        add(globalCounts, side.bans);
        const counts = teamCounts.get(side.teamName) ?? new Map<string, number>();
        add(counts, side.bans);
        teamCounts.set(side.teamName, counts);
        const history = teamRecent.get(side.teamName) ?? [];
        history.push(side.bans);
        teamRecent.set(side.teamName, history);
      }
      continue;
    }
    // Same-day series after the warmup cutoff stay out of both training and evaluation.
    if ([...warmupKeys].some((key) => seriesDates.find(([id]) => id === key)?.[1] === game.date)) continue;
    for (const side of game.teams) {
      add(globalCounts, side.bans);
      const counts = teamCounts.get(side.teamName) ?? new Map<string, number>();
      add(counts, side.bans);
      teamCounts.set(side.teamName, counts);
      const history = teamRecent.get(side.teamName) ?? [];
      history.push(side.bans);
      teamRecent.set(side.teamName, history);
    }
  }

  const fly = buildHistoricalScopeView(games, {
    scope: "opponent-all",
    opponentName: "FlyQuest",
    patch: "all",
    game: "all",
  });
  const head = buildHistoricalScopeView(games, {
    scope: "head-to-head",
    opponentName: "FlyQuest",
    patch: "all",
    game: "all",
  });

  const summary = {
    method: "local-league-ban-set-walk-forward-v1",
    note: "Target is game-level ban-set membership, not next-action ranking. Same-day series after the warmup cutoff are excluded. Metrics are aggregate only.",
    games: games.length,
    series: seriesDates.length,
    warmupSeries: warmup,
    warmupEnd,
    evaluation: {
      global: rate(global),
      team: rate(team),
      recentTeam: rate(recent),
    },
    scopeCheck: {
      flyquestAllGames: fly.games,
      flyquestHeadToHeadGames: head.games,
      populationsDiffer: fly.games !== head.games,
    },
  };

  const outDir = path.join(process.cwd(), ".local-cache");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "league-backtest.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

main();
