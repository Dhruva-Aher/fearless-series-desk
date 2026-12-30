import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runLeagueWideValidation, type LeagueGameRecord } from "../src/lib/analytics/league-wide-validation";
import type { GridPlayerGameRecord } from "../src/lib/grid/players";

const LEAGUE_CANDIDATES = [
  path.resolve(process.cwd(), ".local-cache/league-games.json"),
  path.resolve(process.cwd(), "../fearless-product/.local-cache/league-games.json"),
];
const C9_PLAYERS_PATH = path.resolve(process.cwd(), ".local-cache/c9-player-games.json");
const OUT_PATH = path.resolve(process.cwd(), ".local-cache/league-wide-validation.json");

const leaguePath = LEAGUE_CANDIDATES.find((p) => existsSync(p));
if (!leaguePath) {
  console.error("Authorized local league-games.json not found in .local-cache/.");
  process.exit(1);
}

const leagueGames = JSON.parse(readFileSync(leaguePath, "utf8")) as LeagueGameRecord[];
const c9PlayersRaw = existsSync(C9_PLAYERS_PATH)
  ? (JSON.parse(readFileSync(C9_PLAYERS_PATH, "utf8")) as GridPlayerGameRecord[] | { playerGames?: GridPlayerGameRecord[]; records?: GridPlayerGameRecord[] })
  : [];
const c9Players = Array.isArray(c9PlayersRaw)
  ? c9PlayersRaw
  : (c9PlayersRaw.playerGames ?? c9PlayersRaw.records ?? []);

const report = runLeagueWideValidation(leagueGames, c9Players);

mkdirSync(path.dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
