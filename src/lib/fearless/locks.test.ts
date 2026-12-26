import { describe, expect, it } from "vitest";
import { createEmptySeries, updateGamePlan } from "./engine";
import { isGameLocked, lockGame, spentForGame } from "./locks";

function plannedSeries() {
  let state = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
  state = updateGamePlan(state, 1, { plannedPicks: ["ksante"], opponentPicks: ["ornn"] });
  return updateGamePlan(state, 2, { plannedPicks: ["renekton"], opponentPicks: ["rumble"] });
}

describe("locked games", () => {
  it("does not treat a locked game's own picks as spent when revisiting it", () => {
    const state = lockGame(plannedSeries(), 1);

    expect(isGameLocked(state, 1)).toBe(true);
    expect(spentForGame(state, 1)).toEqual([]);
    expect(spentForGame(state, 2)).toEqual(["ksante", "ornn"]);
  });

  it("shows a locked game only what earlier games spent", () => {
    const state = lockGame(lockGame(plannedSeries(), 1), 2);

    expect(spentForGame(state, 1)).toEqual([]);
    expect(spentForGame(state, 2)).toEqual(["ksante", "ornn"]);
    expect(spentForGame(state, 3)).toEqual(["ksante", "ornn", "renekton", "rumble"]);
  });

  it("does not mark a game locked when the engine rejects it", () => {
    const state = lockGame(plannedSeries(), 1);
    const reused = updateGamePlan(state, 2, { plannedPicks: ["ksante"], opponentPicks: [] });

    expect(() => lockGame(reused, 2)).toThrow("already spent");
    expect(isGameLocked(reused, 2)).toBe(false);
  });

  // Regression test for a real bug found via manual testing: Game 3 could be
  // locked before Game 1 or 2, and the resulting spent champions leaked
  // backward into the still-open earlier games.
  it("refuses to lock a later game before earlier games are locked", () => {
    const state = plannedSeries();
    expect(() => lockGame(state, 2)).toThrow(/Lock Game 1 before Game 2/);
    expect(isGameLocked(state, 2)).toBe(false);
  });
});
