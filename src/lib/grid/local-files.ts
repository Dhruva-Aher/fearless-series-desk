import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createReadStream } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { createZstdDecompress } from "node:zlib";
import {
  championDisplayNames,
  championIdFromName,
  registerChampionName,
  registerChampionNames,
} from "@/lib/data/champions";
import type { HistoricalDraft } from "@/lib/types";
import { parseCsv } from "./csv";
import {
  extractPlayerGames,
  type GridPlayerGameRecord,
  type GridRosterEntry,
} from "./players";
import {
  isCloud9TeamName,
  mapSeriesStateToDrafts,
  opponentIdFromTeamName,
  type GridSeriesState,
} from "./map";

interface LocalGridCache {
  dataDir: string;
  drafts: HistoricalDraft[];
  playerGames: GridPlayerGameRecord[];
  championNames: Record<string, string>;
}

interface SeriesIndexRow {
  series_id: string;
  teams: string;
  file: string;
}

interface GameIndexRow {
  title: string;
  series_id: string;
  session_valid: string;
}

let cache: LocalGridCache | null = null;

export function resetLocalGridCache(): void {
  cache = null;
}

export function resolveStlDataDir(
  cwd = process.cwd(),
  configured = process.env.STL_DATA_DIR,
): string | null {
  const configuredDir = configured?.trim();
  if (configuredDir) {
    return existsSync(path.join(configuredDir, "lol", "series.csv"))
      ? configuredDir
      : null;
  }

  const candidates = [
    path.resolve(cwd, "../stl-hackathon-2026-grid-starter"),
    path.resolve(cwd, "stl-hackathon-2026-grid-starter"),
  ];

  for (const dir of candidates) {
    if (existsSync(path.join(dir, "lol", "series.csv"))) {
      return dir;
    }
  }
  return null;
}

export function localGridAvailable(): boolean {
  return resolveStlDataDir() !== null;
}

export function localGridCacheReady(): boolean {
  const dataDir = resolveStlDataDir();
  return Boolean(dataDir && cache && cache.dataDir === dataDir);
}

export function warmLocalGridCache(): void {
  void ensureCache();
}

function seriesTeams(teams: string): string[] {
  return teams.split(/\s+vs\s+/i).map((part) => part.trim()).filter(Boolean);
}

function isC9Series(teams: string): boolean {
  return seriesTeams(teams).some((name) => isCloud9TeamName(name));
}

function invalidSeriesIds(games: GameIndexRow[]): Set<string> {
  const hasValidSession = new Map<string, boolean>();
  for (const game of games) {
    if (game.title !== "lol") continue;
    const current = hasValidSession.get(game.series_id) ?? false;
    hasValidSession.set(game.series_id, current || game.session_valid === "True");
  }
  const invalid = new Set<string>();
  for (const [seriesId, valid] of hasValidSession) {
    if (!valid) invalid.add(seriesId);
  }
  return invalid;
}

function preferState(
  current: GridSeriesState | null,
  candidate: GridSeriesState,
): GridSeriesState {
  if (!current) return candidate;
  const currentHasDrafts = (current.games ?? []).some(
    (game) => (game.draftActions ?? []).length > 0,
  );
  const candidateHasDrafts = (candidate.games ?? []).some(
    (game) => (game.draftActions ?? []).length > 0,
  );
  if (candidateHasDrafts && !currentHasDrafts) return candidate;
  if (candidate.valid === false && current.valid !== false) return current;
  if (candidate.valid !== false && current.valid === false) return candidate;
  return candidate;
}

async function readLastFullSeriesState(
  filePath: string,
): Promise<GridSeriesState | null> {
  const input = createReadStream(filePath).pipe(createZstdDecompress());
  const lines = createInterface({ input, crlfDelay: Infinity });

  let sessionState: GridSeriesState | null = null;
  let best: GridSeriesState | null = null;

  for await (const line of lines) {
    if (!line.trim()) continue;
    let envelope: {
      events?: Array<{
        type?: string;
        includesFullState?: boolean;
        seriesState?: GridSeriesState;
      }>;
    };
    try {
      envelope = JSON.parse(line) as typeof envelope;
    } catch {
      continue;
    }

    for (const event of envelope.events ?? []) {
      if (event.type === "grid-started-feed") {
        if (sessionState) best = preferState(best, sessionState);
        sessionState = null;
      }
      if (event.includesFullState && event.seriesState) {
        sessionState = event.seriesState;
      }
    }
  }

  if (sessionState) best = preferState(best, sessionState);
  return best;
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function loadChampionCatalog(dataDir: string): void {
  const charactersPath = path.join(dataDir, "meta", "characters.csv");
  if (!existsSync(charactersPath)) return;
  const rows = parseCsv(readFileSync(charactersPath, "utf8"));
  for (const row of rows) {
    if (row.title !== "lol" || !row.name) continue;
    registerChampionName(championIdFromName(row.name), row.name);
  }
}

async function loadAllC9Data(
  dataDir: string,
): Promise<{ drafts: HistoricalDraft[]; playerGames: GridPlayerGameRecord[] }> {
  loadChampionCatalog(dataDir);

  const seriesRows = parseCsv(
    readFileSync(path.join(dataDir, "lol", "series.csv"), "utf8"),
  ) as unknown as SeriesIndexRow[];
  const gamesPath = path.join(dataDir, "meta", "games.csv");
  const invalid = existsSync(gamesPath)
    ? invalidSeriesIds(parseCsv(readFileSync(gamesPath, "utf8")) as unknown as GameIndexRow[])
    : new Set<string>();

  const c9Series = seriesRows.filter((row) => isC9Series(row.teams));
  const rosterPath = path.join(dataDir, "meta", "rosters.csv");
  const rosterRows = existsSync(rosterPath)
    ? (parseCsv(readFileSync(rosterPath, "utf8")) as GridRosterEntry[])
    : [];
  const rostersBySeries = new Map<string, GridRosterEntry[]>();
  for (const roster of rosterRows) {
    if (!roster.series_id) continue;
    const current = rostersBySeries.get(roster.series_id) ?? [];
    current.push(roster);
    rostersBySeries.set(roster.series_id, current);
  }
  const mappedBySeries = await mapPool(c9Series, 4, async (row) => {
    if (invalid.has(row.series_id)) return { drafts: [], playerGames: [] };
    const relative = row.file || `lol/events_${row.series_id}_grid.jsonl.zst`;
    const filePath = safeJoin(dataDir, relative);
    if (!filePath || !existsSync(filePath)) return { drafts: [], playerGames: [] };
    try {
      const state = await readLastFullSeriesState(filePath);
      if (!state || state.valid === false) return { drafts: [], playerGames: [] };
      const drafts = mapSeriesStateToDrafts(state);
      const c9Team = (state.teams ?? []).find((team) => isCloud9TeamName(team.name ?? ""));
      const opponentTeam = (state.teams ?? []).find((team) => team.id !== c9Team?.id);
      const c9TeamId = c9Team?.id;
      const opponentTeamId = opponentTeam?.id;
      const playerGames = c9TeamId && opponentTeamId
        ? extractPlayerGames(
            state,
            c9TeamId,
            opponentTeamId,
            rostersBySeries.get(row.series_id) ?? [],
          )
        : [];
      return { drafts, playerGames };
    } catch {
      // Skip a corrupt or partial feed; other series still load.
      return { drafts: [], playerGames: [] };
    }
  });

  return {
    drafts: mappedBySeries
      .flatMap((series) => series.drafts)
      .sort((a, b) => a.date.localeCompare(b.date) || a.matchId.localeCompare(b.matchId)),
    playerGames: mappedBySeries.flatMap((series) => series.playerGames),
  };
}

function safeJoin(rootDir: string, relative: string): string | null {
  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, relative);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function playerCachePath(): string {
  return path.join(process.cwd(), ".local-cache", "c9-player-games.json");
}

function readPlayerDiskCache(dataDir: string): LocalGridCache | null {
  const file = playerCachePath();
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as {
      dataDir?: string;
      drafts?: HistoricalDraft[];
      playerGames?: GridPlayerGameRecord[];
      championNames?: Record<string, string>;
    };
    if (parsed.dataDir !== dataDir || !parsed.drafts || !parsed.playerGames) return null;
    const championNames = { ...championDisplayNames(), ...(parsed.championNames ?? {}) };
    registerChampionNames(championNames);
    return {
      dataDir,
      drafts: parsed.drafts,
      playerGames: parsed.playerGames,
      championNames,
    };
  } catch {
    return null;
  }
}

function writePlayerDiskCache(next: LocalGridCache): void {
  const dir = path.join(process.cwd(), ".local-cache");
  mkdirSync(dir, { recursive: true });
  writeFileSync(playerCachePath(), JSON.stringify({
    dataDir: next.dataDir,
    drafts: next.drafts,
    playerGames: next.playerGames,
    championNames: next.championNames,
  }));
}

async function ensureCache(): Promise<LocalGridCache | null> {
  const dataDir = resolveStlDataDir();
  if (!dataDir) return null;
  if (cache && cache.dataDir === dataDir) return cache;
  const disk = readPlayerDiskCache(dataDir);
  if (disk) {
    cache = disk;
    return cache;
  }
  const { drafts, playerGames } = await loadAllC9Data(dataDir);
  cache = {
    dataDir,
    drafts,
    playerGames,
    championNames: championDisplayNames(),
  };
  if (!process.env.VITEST) writePlayerDiskCache(cache);
  return cache;
}

export async function loadLocalGridDrafts(
  opponentId: string,
): Promise<{ drafts: HistoricalDraft[]; championNames: Record<string, string> } | null> {
  const loaded = await loadLocalGridData(opponentId);
  if (!loaded) return null;
  return { drafts: loaded.drafts, championNames: loaded.championNames };
}

export async function loadLocalGridData(
  opponentId: string,
): Promise<{
  drafts: HistoricalDraft[];
  playerGames: GridPlayerGameRecord[];
  championNames: Record<string, string>;
} | null> {
  const loaded = await ensureCache();
  if (!loaded) return null;
  return {
    drafts: loaded.drafts.filter((draft) => draft.opponentId === opponentId),
    playerGames: loaded.playerGames.filter((game) => game.opponentId === opponentId),
    championNames: loaded.championNames,
  };
}

/** Local development only: returns restricted source rows to the server for aggregation. */
export async function loadLocalGridPlayerData(): Promise<{
  totalGames: number;
  playerGames: GridPlayerGameRecord[];
} | null> {
  const loaded = await ensureCache();
  if (!loaded) return null;
  return { totalGames: loaded.drafts.length, playerGames: loaded.playerGames };
}

export function opponentIdFromSeriesTeams(teams: string): string | null {
  const names = seriesTeams(teams).filter((name) => !isCloud9TeamName(name));
  return names[0] ? opponentIdFromTeamName(names[0]) : null;
}
