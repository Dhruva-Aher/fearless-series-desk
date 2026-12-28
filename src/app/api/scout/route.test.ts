import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetLocalGridCache } from "@/lib/grid/local-files";
import { GET } from "./route";

const previousDataDir = process.env.STL_DATA_DIR;

afterEach(() => {
  resetLocalGridCache();
  if (previousDataDir === undefined) delete process.env.STL_DATA_DIR;
  else process.env.STL_DATA_DIR = previousDataDir;
});

describe("GET /api/scout", () => {
  it("returns dated aggregate summaries without any draft rows", async () => {
    process.env.STL_DATA_DIR = "/nonexistent-stl-grid-dir";
    resetLocalGridCache();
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
    expect(payload.recommendationEvidence.method).toBe("fearless-opportunity-counts-v3");
    expect(payload.recommendationPriorStrength).toBe(payload.summaries.all.recommendationPriorStrength);
    expect(payload.recommendationModelConfig.method).toBe("nested-chronological-top3-v1");
    expect(payload.backtestSummary.result.method).toBe("previously-inspected-chronological-series-holdout-v1");
    expect(payload.backtestSummary.nested.method).toBe("nested-rolling-origin-series-v1");
    expect(payload.backtestSummary.result.split.testSeries).toBeGreaterThan(0);
    expect(serialized).not.toMatch(/"(?:matchId|ourPicks|opponentPicks|ourBans|opponentBans|spentEntering|drafts)"/);
    expect(payload.playerIntelligence).toBeUndefined();
    expect(serialized).not.toMatch(/"(?:playerId|playerName|seriesId|gameTimestamp)"/);
  });

  it("rejects an unknown opponent", async () => {
    const response = await GET(
      new NextRequest("https://fearless-series-desk.test/api/scout?opponent=unknown"),
    );

    expect(response.status).toBe(400);
  });

  it("returns 404 when a valid opponent is missing from the snapshot", async () => {
    vi.resetModules();
    vi.doMock("@/lib/data/scout-snapshot.json", () => ({
      default: {
        snapshotDate: "2026-12-25",
        totalGames: 1,
        opponentCount: 1,
        scope: "Official GRID C9 games against tracked opponents.",
        championNames: {},
        opponents: {},
      },
    }));

    try {
      const { GET: getWithMissingSnapshot } = await import("./route");
      const response = await getWithMissingSnapshot(
        new NextRequest("https://fearless-series-desk.test/api/scout?opponent=fly"),
      );

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "No aggregate snapshot for this opponent",
      });
    } finally {
      vi.doUnmock("@/lib/data/scout-snapshot.json");
      vi.resetModules();
    }
  });
});