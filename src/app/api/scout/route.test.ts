import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/scout", () => {
  it("returns dated aggregate summaries without any draft rows", async () => {
    const response = await GET(
      new NextRequest("https://fearless-series-desk.test/api/scout?opponent=fly"),
    );
    const payload = await response.json();
    const serialized = JSON.stringify(payload);

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      source: "aggregate-snapshot",
      opponentId: "fly",
    });
    expect(payload.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(payload.summaries.all.pack.matchCount).toBeGreaterThan(0);
    expect(serialized).not.toMatch(/"(?:matchId|ourPicks|opponentPicks|ourBans|opponentBans|spentEntering|drafts)"/);
  });

  it("rejects an unknown opponent", async () => {
    const response = await GET(
      new NextRequest("https://fearless-series-desk.test/api/scout?opponent=unknown"),
    );

    expect(response.status).toBe(400);
  });
});