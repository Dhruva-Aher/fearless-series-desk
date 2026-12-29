import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { championDisplayNames, registerChampionNames } from "@/lib/data/champions";
import { OPPONENTS } from "@/lib/data/opponents";
import backtestSummary from "@/lib/data/backtest-summary.json";
import { buildScoutSnapshot } from "@/lib/data/scout-snapshot";
import { loadLocalGridDrafts } from "@/lib/grid/local-files";
import { runWalkForwardBacktest } from "@/lib/analytics/backtest";

async function main() {
  const datasets = [];
  let championNames: Record<string, string> | undefined;

  for (const opponent of OPPONENTS) {
    const local = await loadLocalGridDrafts(opponent.id);
    if (!local) {
      throw new Error("Official local GRID data is unavailable; set STL_DATA_DIR or clone the starter beside this repo.");
    }
    championNames ??= local.championNames;
    datasets.push({ opponentId: opponent.id, drafts: local.drafts });
  }

  if (!championNames || datasets.every((dataset) => dataset.drafts.length === 0)) {
    throw new Error("No official C9 GRID drafts were loaded; refusing to generate an empty snapshot.");
  }

  const previousPath = path.join(process.cwd(), "src/lib/data/scout-snapshot.json");
  const previousNames = existsSync(previousPath)
    ? (JSON.parse(readFileSync(previousPath, "utf8")) as { championNames?: Record<string, string> }).championNames ?? {}
    : {};
  championNames = { ...previousNames, ...championDisplayNames(), ...championNames };
  registerChampionNames(championNames);
  const allDrafts = datasets.flatMap((dataset) => dataset.drafts);
  const recommendationPriorStrength = runWalkForwardBacktest(allDrafts).priorStrength;
  const recommendationModelConfig = backtestSummary.nested.deploymentModelConfig;
  const snapshot = buildScoutSnapshot(
    datasets,
    championNames,
    new Date().toISOString().slice(0, 10),
    recommendationPriorStrength,
    recommendationModelConfig,
  );
  const output = path.join(process.cwd(), "src/lib/data/scout-snapshot.json");
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(snapshot)}\n`);

  console.log(
    `Wrote ${output}: ${snapshot.totalGames} games across ${snapshot.opponentCount} opponents, dated ${snapshot.snapshotDate}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});