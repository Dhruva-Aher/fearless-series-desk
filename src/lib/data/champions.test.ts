import { describe, expect, it } from "vitest";
import {
  allChampionIds,
  registerChampionNames,
  registeredOnlyChampionIds,
  championName,
  CHAMPIONS,
} from "@/lib/data/champions";

describe("champion roster", () => {
  it("is large enough to complete a full Fearless BO5 (needs ~50 unique picks)", () => {
    expect(CHAMPIONS.length).toBeGreaterThanOrEqual(50);
  });

  // Regression test for a real bug found via manual testing: recommendations are
  // computed from the full real GRID champion set, but the picker only ever
  // rendered the curated CHAMPIONS roster, so a recommendation could name a
  // champion nobody could actually select. allChampionIds() must include any
  // champion registered from real data, not just the curated demo roster.
  it("includes champions registered from real GRID data, not just the curated roster", () => {
    registerChampionNames({ pantheon: "Pantheon", notarealid: "Not A Real Champion" });

    expect(CHAMPIONS.some((c) => c.id === "pantheon")).toBe(false);
    expect(registeredOnlyChampionIds()).toContain("pantheon");
    expect(allChampionIds()).toContain("pantheon");
    expect(championName("pantheon")).toBe("Pantheon");
  });
});
