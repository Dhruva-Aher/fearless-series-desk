import { describe, expect, it } from "vitest";
import { HISTORICAL_DRAFTS } from "@/lib/data/drafts";
import { computeHowToWin } from "./howToWin";

describe("how-to-win insights", () => {
  it("returns evidence-backed insights for FlyQuest", () => {
    const drafts = HISTORICAL_DRAFTS.filter((d) => d.opponentId === "fly");
    const insights = computeHowToWin(drafts);
    expect(insights.length).toBeGreaterThan(0);
    for (const row of insights) {
      expect(row.sampleSize).toBeGreaterThan(0);
      expect(row.count).toBeLessThanOrEqual(row.sampleSize);
      expect(row.detail).toMatch(/n=|\/\d+/);
    }
  });
});
