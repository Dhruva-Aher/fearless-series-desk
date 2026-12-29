import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { evaluateRetrospectiveStressUtility } from "../src/lib/analytics/stress-utility-eval";
import type { GridPlayerGameRecord } from "../src/lib/grid/players";
import type { HistoricalDraft } from "../src/lib/types";

interface CachedPlayerData {
  drafts: HistoricalDraft[];
  playerGames: GridPlayerGameRecord[];
}

function main() {
  const cache = path.join(process.cwd(), ".local-cache", "c9-player-games.json");
  if (!existsSync(cache)) {
    throw new Error("Local C9 player-game cache is missing (.local-cache/c9-player-games.json).");
  }
  const data = JSON.parse(readFileSync(cache, "utf8")) as CachedPlayerData;
  const summary = evaluateRetrospectiveStressUtility(data.drafts, data.playerGames);

  const outDir = path.join(process.cwd(), ".local-cache");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "stress-utility.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

main();
