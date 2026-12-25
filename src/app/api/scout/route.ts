import { NextRequest, NextResponse } from "next/server";
import scoutSnapshot from "@/lib/data/scout-snapshot.json";
import { scoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { OPPONENTS } from "@/lib/data/opponents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const opponentId = req.nextUrl.searchParams.get("opponent") ?? "fly";
  if (!OPPONENTS.some((o) => o.id === opponentId)) {
    return NextResponse.json({ error: "Unknown opponent" }, { status: 400 });
  }

  const payload = scoutSnapshotApiPayload(scoutSnapshot, opponentId);
  if (!payload) {
    return NextResponse.json(
      { error: "No aggregate snapshot for this opponent" },
      { status: 404 },
    );
  }
  return NextResponse.json(payload);
}
