import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createReadStream } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { createZstdDecompress } from "node:zlib";
import { parseCsv } from "../src/lib/grid/csv";
import { resolveStlDataDir } from "../src/lib/grid/local-files";
import { mapSeriesStateToDrafts, type GridSeriesState } from "../src/lib/grid/map";
import {
  accumulateQuality,
  emptyQuality,
  mapSeriesToCorpusGames,
  summarizeTeamScope,
  type CorpusGame,
} from "../src/lib/grid/corpus";

interface SeriesIndexRow {
  series_id: string;
  teams: string;
  file: string;
  event?: string;
}

interface GameIndexRow {
  title: string;
  series_id: string;
  session_valid: string;
}

async function readLastFullSeriesState(filePath: string): Promise<GridSeriesState | null> {
  const input = createReadStream(filePath).pipe(createZstdDecompress());
  const lines = createInterface({ input, crlfDelay: Infinity });
  let best: GridSeriesState | null = null;
  for await (const line of lines) {
    if (!line.trim()) continue;
    try {
      const envelope = JSON.parse(line) as { events?: Array<{ includesFullState?: boolean; seriesState?: GridSeriesState }> };
      for (const event of envelope.events ?? []) {
        if (event.includesFullState && event.seriesState) best = event.seriesState;
      }
    } catch {
      continue;
    }
  }
  return best;
}

function invalidSeriesIds(games: GameIndexRow[]): Set<string> {
  const valid = new Map<string, boolean>();
  for (const game of games) {
    if (game.title !== "lol") continue;
    valid.set(game.series_id, (valid.get(game.series_id) ?? false) || game.session_valid === "True");
  }
  return new Set([...valid.entries()].filter(([, ok]) => !ok).map(([id]) => id));
}

async function main() {
  const dataDir = resolveStlDataDir();
  if (!dataDir) throw new Error("Official GRID starter folder was not found.");
  const seriesRows = parseCsv(readFileSync(path.join(dataDir, "lol", "series.csv"), "utf8")) as unknown as SeriesIndexRow[];
  const gamesPath = path.join(dataDir, "meta", "games.csv");
  const invalid = existsSync(gamesPath)
    ? invalidSeriesIds(parseCsv(readFileSync(gamesPath, "utf8")) as unknown as GameIndexRow[])
    : new Set<string>();

  const report = emptyQuality();
  report.series = seriesRows.length;
  const organizations = new Set<string>();
  const patches = new Set<string>();
  const dates: string[] = [];
  const uniquePlayers = new Set<string>();
  const games: CorpusGame[] = [];
  const competitions = new Set<string>();

  for (const row of seriesRows) {
    report.filesScanned += 1;
    if (row.event) competitions.add(row.event);
    if (invalid.has(row.series_id)) {
      report.exclusionReasons["invalid-session"] = (report.exclusionReasons["invalid-session"] ?? 0) + 1;
      const relativeInvalid = row.file || `lol/events_${row.series_id}_grid.jsonl.zst`;
      const invalidPath = path.resolve(dataDir, relativeInvalid);
      if (invalidPath.startsWith(path.resolve(dataDir)) && existsSync(invalidPath)) {
        try {
          const invalidState = await readLastFullSeriesState(invalidPath);
          const invalidGames = invalidState?.games?.length ?? 0;
          report.excludedGames += invalidGames;
          report.exclusionReasons["invalid-session-games"] = (report.exclusionReasons["invalid-session-games"] ?? 0) + invalidGames;
        } catch {
          report.filesUnreadable += 1;
        }
      }
      continue;
    }
    const relative = row.file || `lol/events_${row.series_id}_grid.jsonl.zst`;
    const filePath = path.resolve(dataDir, relative);
    if (!filePath.startsWith(path.resolve(dataDir)) || !existsSync(filePath)) {
      report.filesMissing += 1;
      continue;
    }
    try {
      const state = await readLastFullSeriesState(filePath);
      if (!state) {
        report.filesUnreadable += 1;
        continue;
      }
      if (state.valid !== false) report.validSeries += 1;
      const mapped = mapSeriesToCorpusGames(state, row.series_id);
      for (const playerId of mapped.players) uniquePlayers.add(playerId);
      const exclusions = { ...mapped.exclusions };
      if (state.valid === false) {
        const invalidGames = state.games?.length ?? 0;
        report.exclusionReasons["series-marked-invalid"] = (report.exclusionReasons["series-marked-invalid"] ?? 0) + (exclusions["series-marked-invalid"] ?? 1);
        delete exclusions["series-marked-invalid"];
        exclusions["series-marked-invalid-games"] = invalidGames;
      }
      accumulateQuality(report, mapped.games, exclusions, organizations, patches, dates, mapped.players.length, mapped.gamesWithCharacters);
      games.push(...mapped.games);
      const snapshotDrafts = mapSeriesStateToDrafts(state);
      report.c9GamesMappedByCurrentSnapshot += snapshotDrafts.length;
      if (snapshotDrafts.length > 0) report.c9Series += 1;
    } catch {
      report.filesUnreadable += 1;
    }
  }

  dates.sort();
  report.organizations = organizations.size;
  report.uniquePlayers = uniquePlayers.size;
  report.playersObserved = uniquePlayers.size;
  report.patches = [...patches].sort();
  report.competitions = [...competitions].sort();
  report.dateRange = { from: dates[0] ?? "", to: dates.at(-1) ?? "" };

  const c9Scopes = {
    cloud9: summarizeTeamScope(games, [...organizations].find((name) => name.toLowerCase().includes("cloud9")) ?? "Cloud9"),
  };
  const flyName = [...organizations].find((name) => name.toLowerCase().includes("flyquest"));
  const cacheDir = path.join(process.cwd(), ".local-cache");
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(path.join(cacheDir, "league-quality.json"), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(cacheDir, "league-games.json"), `${JSON.stringify(games)}\n`);
  writeFileSync(path.join(cacheDir, "league-scopes.json"), `${JSON.stringify({
    cloud9: c9Scopes.cloud9,
    flyquest: flyName ? summarizeTeamScope(games, flyName) : null,
  }, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
