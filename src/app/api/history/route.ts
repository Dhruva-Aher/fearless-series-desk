import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { localGridAvailable } from "@/lib/grid/local-files";
import { summarizeTeamScope, type CorpusGame, type CorpusQualityReport } from "@/lib/grid/corpus";
import { isCloud9TeamName } from "@/lib/grid/map";
import { buildHistoricalScopeView, type GameBucket, type HistoricalScopeId } from "@/lib/grid/scopes";
import { getOpponent } from "@/lib/data/opponents";
import { buildHistoricalReplay, revealLaterGames } from "@/lib/history/replay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cachePath(name: string): string {
  return path.join(process.cwd(), ".local-cache", name);
}

function readJson<T>(name: string): T | null {
  const file = cachePath(name);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** Local authorized replay and league scopes. Never available on a host without GRID files. */
export async function GET(req: NextRequest) {
  if (!localGridAvailable()) {
    return NextResponse.json({
      available: false,
      reason: "Historical replay and league scopes require the authorized local GRID folder.",
    });
  }
  const quality = readJson<CorpusQualityReport>("league-quality.json");
  const games = readJson<CorpusGame[]>("league-games.json");
  if (!quality || !games) {
    return NextResponse.json({
      available: false,
      reason: "Local corpus has not been built. Run npm run corpus:build.",
    });
  }

  const scopeId = req.nextUrl.searchParams.get("scope") as HistoricalScopeId | null;
  if (scopeId) {
    const allowed: HistoricalScopeId[] = ["head-to-head", "opponent-all", "cloud9-all", "league"];
    if (!allowed.includes(scopeId)) return NextResponse.json({ error: "Unknown scope" }, { status: 400 });
    const opponentId = req.nextUrl.searchParams.get("opponent") ?? "fly";
    const opponent = getOpponent(opponentId);
    if (!opponent) return NextResponse.json({ error: "Unknown opponent" }, { status: 400 });
    const patch = req.nextUrl.searchParams.get("patch") || "all";
    const game = (req.nextUrl.searchParams.get("game") || "all") as GameBucket;
    if (!["all", "1", "2", "later"].includes(game)) return NextResponse.json({ error: "Unknown game filter" }, { status: 400 });
    const view = buildHistoricalScopeView(games, {
      scope: scopeId,
      opponentName: opponent.name,
      patch,
      game,
    });
    return NextResponse.json({
      available: true,
      provenance: "Authorized local GRID aggregates. Player rows are omitted.",
      patches: [...new Set(games.map((item) => item.patch))].sort(),
      view,
    });
  }

  const seriesKey = req.nextUrl.searchParams.get("series");
  const stopAfter = Number(req.nextUrl.searchParams.get("stopAfter") ?? "0");
  if (seriesKey) {
    if (!Number.isInteger(stopAfter) || stopAfter < 1) {
      return NextResponse.json({
        error: "Replay requires a positive stopAfter so later games stay hidden until reveal.",
      }, { status: 400 });
    }
    const seriesGames = games.filter((game) => game.seriesKey === seriesKey).sort((a, b) => a.gameIndex - b.gameIndex);
    if (seriesGames.length === 0) return NextResponse.json({ error: "Unknown local series" }, { status: 404 });
    const view = buildHistoricalReplay({
      seriesGames,
      leagueGames: games,
      stopAfter,
    });
    const reveal = req.nextUrl.searchParams.get("reveal") === "1"
      ? revealLaterGames(seriesGames, stopAfter)
      : [];
    return NextResponse.json({
      available: true,
      provenance: "Authorized local GRID reconstruction. Player names are omitted.",
      ...view,
      reveal,
    });
  }

  const c9Series = new Map<string, { seriesKey: string; date: string; opponent: string; games: number; format: string; label: string }>();
  for (const game of games) {
    const c9 = game.teams.find((team) => isCloud9TeamName(team.teamName));
    const opponent = game.teams.find((team) => !isCloud9TeamName(team.teamName));
    if (!c9 || !opponent) continue;
    const current = c9Series.get(game.seriesKey) ?? {
      seriesKey: game.seriesKey,
      date: game.date,
      opponent: opponent.teamName,
      games: 0,
      format: game.format,
      label: "",
    };
    current.games += 1;
    current.label = `${game.date} · Cloud9 vs ${opponent.teamName} · ${game.format} · ${current.games} games`;
    c9Series.set(game.seriesKey, current);
  }

  const opponents = [...new Set([...c9Series.values()].map((item) => item.opponent))].sort((a, b) => a.localeCompare(b));
  return NextResponse.json({
    available: true,
    quality,
    scopes: {
      headToHeadNote: "Public snapshot remains Cloud9 versus the tracked opponent. League scopes below are local aggregates.",
      cloud9: summarizeTeamScope(games, [...new Set(games.flatMap((game) => game.teams.map((team) => team.teamName)))].find((name) => isCloud9TeamName(name)) ?? "Cloud9"),
      leagueGames: quality.eligibleGames,
      opponents: opponents.map((name) => summarizeTeamScope(games, name)),
    },
    series: [...c9Series.values()].sort((a, b) => b.date.localeCompare(a.date) || a.opponent.localeCompare(b.opponent)),
  });
}
