import { NextRequest, NextResponse } from "next/server";
import scoutSnapshot from "@/lib/data/scout-snapshot.json";
import backtestSummary from "@/lib/data/backtest-summary.json";
import { scoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { OPPONENTS } from "@/lib/data/opponents";
import { buildPlayerIntelligence } from "@/lib/insights/players";
import {
  loadLocalGridPlayerData,
  localGridAvailable,
  localGridCacheReady,
  warmLocalGridCache,
} from "@/lib/grid/local-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const opponentId = req.nextUrl.searchParams.get("opponent") ?? "fly";
  if (!OPPONENTS.some((o) => o.id === opponentId)) {
    return NextResponse.json({ error: "Unknown opponent" }, { status: 400 });
  }

  const payload = scoutSnapshotApiPayload(scoutSnapshot, opponentId, backtestSummary);
  if (!payload) {
    return NextResponse.json(
      { error: "No aggregate snapshot for this opponent" },
      { status: 404 },
    );
  }
  // Authorized local files only. A production host without that folder never
  // receives player rows, and the rows are not written into the public snapshot.
  if (localGridAvailable() && !localGridCacheReady()) {
    warmLocalGridCache();
    payload.playerIntelligencePending = true;
    return NextResponse.json(payload);
  }
  const localPlayerData = await loadLocalGridPlayerData();
  if (localPlayerData) {
    payload.playerIntelligence = buildPlayerIntelligence(
      localPlayerData.playerGames,
      localPlayerData.totalGames,
      opponentId,
    );
  }
  return NextResponse.json(payload);
}
