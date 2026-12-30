import { describe, expect, it } from "vitest";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import { predictPhase1BansLive } from "./live-phase1-predictor";

describe("live browser phase-one ban predictor", () => {
  it("runs exported 2025 weights, excludes spent champions, and prioritizes repeated bans", () => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "tl", patch: "15.22" });
    state = updateGamePlan(state, 1, {
      priorityBans: ["sylas"],
      plannedPicks: ["ksante", "vi", "azir", "jinx", "karma"],
      opponentPicks: ["sion", "viego", "taliyah", "aphelios", "leona"],
    });
    const result = predictPhase1BansLive(
      state,
      2,
      {
        topBans: [
          { championId: "cassiopeia", count: 12, sampleSize: 24 },
          { championId: "sylas", count: 5, sampleSize: 24 },
          { championId: "gnar", count: 5, sampleSize: 24 },
        ],
        topPicks: [{ championId: "ksante", count: 6, sampleSize: 24 }],
      },
      ["gnar", "varus", "ksante", "sylas"],
      5,
    );

    expect(result.predictions.length).toBeGreaterThan(0);
    // Spent G1 pick "ksante" must NEVER appear as a G2 ban candidate.
    expect(result.predictions.some((p) => p.championId === "ksante")).toBe(false);
    // Same-series ban "sylas" must rank ahead of lower-evidence "varus".
    const sylas = result.predictions.find((p) => p.championId === "sylas");
    const varus = result.predictions.find((p) => p.championId === "varus");
    expect(sylas).toBeDefined();
    if (varus) expect(sylas!.ensembleScore).toBeGreaterThan(varus.ensembleScore);
    for (const p of result.predictions) {
      expect(Number.isFinite(p.ensembleScore)).toBe(true);
      expect(Number.isFinite(p.logisticScore)).toBe(true);
    }
  });

  it("abstains with insufficient-evidence when no opponent ban or same-series evidence exists", () => {
    const empty = createEmptySeries({ format: "Bo5", opponentId: "tl", patch: "15.22" });
    const result = predictPhase1BansLive(
      empty,
      5,
      { topBans: [], topPicks: [{ championId: "rumble", count: 5, sampleSize: 24 }] },
      ["gnar", "bard", "sylas"],
      5,
    );
    expect(result.status).toBe("insufficient-evidence");
    expect(result.predictions).toEqual([]);
  });

  it("abstains when the only documented ban is already spent (no alphabetical fallback)", () => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "tl", patch: "15.22" });
    state = updateGamePlan(state, 1, {
      priorityBans: [],
      plannedPicks: ["ksante", "vi", "azir", "jinx", "karma"],
      opponentPicks: ["sion", "viego", "taliyah", "aphelios", "leona"],
    });
    const result = predictPhase1BansLive(
      state,
      5,
      { topBans: [{ championId: "vi", count: 8, sampleSize: 24 }], topPicks: [] },
      ["bard", "gnar", "maokai", "milio", "sejuani"],
      5,
    );
    expect(result.status).toBe("insufficient-evidence");
    expect(result.predictions).toEqual([]);
  });
});
