import { NextRequest, NextResponse } from "next/server";
import { fetchScoutPayload } from "@/lib/data/grid-connector";
import { OPPONENTS } from "@/lib/data/opponents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const opponentId = req.nextUrl.searchParams.get("opponent") ?? "fly";
  if (!OPPONENTS.some((o) => o.id === opponentId)) {
    return NextResponse.json({ error: "Unknown opponent" }, { status: 400 });
  }

  const payload = await fetchScoutPayload(opponentId);
  return NextResponse.json(payload);
}
