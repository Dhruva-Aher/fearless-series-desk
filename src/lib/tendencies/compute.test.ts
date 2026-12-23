import { describe, expect, it } from "vitest";
import { computeTendencyPack } from "./compute";

describe("tendency pack", () => {
  it("surfaces sample sizes for FlyQuest", () => {
    const pack = computeTendencyPack("fly", "all");
    expect(pack.matchCount).toBeGreaterThan(0);
    expect(pack.topBans[0]?.sampleSize).toBe(pack.matchCount);
    expect(pack.topPicks.length).toBeGreaterThan(0);
    expect(pack.gameIndexShiftNotes.length).toBeGreaterThan(0);
  });

  it("only reports ban→answer when that champion was actually banned by us", () => {
    const pack = computeTendencyPack("fly", "all");
    for (const row of pack.answersAfterBan) {
      expect(row.sampleSize).toBeGreaterThanOrEqual(2);
      expect(row.answerChampionId).not.toBe(row.bannedChampionId);
      expect(row.count).toBeLessThanOrEqual(row.sampleSize);
    }
  });

  it("filters by patch", () => {
    const pack = computeTendencyPack("fly", "15.21");
    expect(pack.patchFilter).toBe("15.21");
    expect(pack.matchCount).toBeGreaterThan(0);
    expect(pack.matchCount).toBeLessThan(computeTendencyPack("fly", "all").matchCount);
  });
});
