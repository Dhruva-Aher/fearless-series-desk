import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runPhase1BanEval, type RawLeagueGame } from "../src/lib/analytics/phase1-ban-eval";

const CANDIDATES = [
  path.resolve(process.cwd(), ".local-cache/league-games.json"),
  path.resolve(process.cwd(), "../fearless-product/.local-cache/league-games.json"),
];
const OUT_PATH = path.resolve(process.cwd(), ".local-cache/phase1-ban-eval.json");

const srcPath = CANDIDATES.find((p) => existsSync(p));
if (!srcPath) {
  console.error("Authorized local league-games.json not found.");
  process.exit(1);
}

const games = JSON.parse(readFileSync(srcPath, "utf8")) as RawLeagueGame[];
const report = runPhase1BanEval(games);
mkdirSync(path.dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
