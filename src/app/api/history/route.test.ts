import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { localGridAvailable, resetLocalGridCache } from "@/lib/grid/local-files";
import { GET } from "./route";

const previousDataDir = process.env.STL_DATA_DIR;

afterEach(() => {
  resetLocalGridCache();
  if (previousDataDir === undefined) delete process.env.STL_DATA_DIR;
  else process.env.STL_DATA_DIR = previousDataDir;
});

describe("GET /api/history", () => {
  it("does not load reconstructions when the authorized GRID folder is absent", async () => {
    process.env.STL_DATA_DIR = "/nonexistent-stl-grid-dir";
    resetLocalGridCache();
    const response = await GET(new NextRequest("https://fearless-series-desk.test/api/history?series=local&stopAfter=2"));
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload).toEqual({
      available: false,
      reason: "Historical replay and league scopes require the authorized local GRID folder.",
    });
    expect(JSON.stringify(payload)).not.toMatch(/visibleGames|playerId|seriesKey/);
  });

  it("requires a positive stopAfter before returning a local series", async () => {
    if (previousDataDir === undefined) delete process.env.STL_DATA_DIR;
    else process.env.STL_DATA_DIR = previousDataDir;
    resetLocalGridCache();
    if (!localGridAvailable()) return;
    const listed = await GET(new NextRequest("https://fearless-series-desk.test/api/history"));
    const listing = await listed.json();
    if (!listing.available || !listing.series?.[0]?.seriesKey) return;
    const seriesKey = listing.series[0].seriesKey as string;
    const response = await GET(
      new NextRequest(`https://fearless-series-desk.test/api/history?series=${encodeURIComponent(seriesKey)}`),
    );
    const payload = await response.json();
    expect(response.status).toBe(400);
    expect(payload.error).toMatch(/stopAfter/);
    expect(payload.visibleGames).toBeUndefined();
  });
});
