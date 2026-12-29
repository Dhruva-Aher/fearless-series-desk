import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { evaluateLeagueBanCoverage } from "../src/lib/analytics/league-ban-eval";
import type { CorpusGame } from "../src/lib/grid/corpus";
import { buildHistoricalScopeView } from "../src/lib/grid/scopes";

function main() {
  const cache = path.join(process.cwd(), ".local-cache", "league-games.json");
  if (!existsSync(cache)) {
    throw new Error("Local corpus is missing. Run npm run corpus:build.");
  }
  const games = JSON.parse(readFileSync(cache, "utf8")) as CorpusGame[];
  const evaluation = evaluateLeagueBanCoverage(games);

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
    ...evaluation,
    note: "Target is game-level ban-set membership, not next-action ranking. Each evaluated series S sees only training series T whose final valid game date endDate(T) is strictly earlier than startDate(S), preventing same-day and midnight-crossing self-leakage. Metrics are aggregate only.",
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
