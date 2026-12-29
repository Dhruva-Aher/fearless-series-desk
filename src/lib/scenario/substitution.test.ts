import { describe, expect, it } from "vitest";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import type { SeriesState } from "@/lib/types";
import { illustrativeC9RolePools } from "./simulate";
import {
  applyChampionScenario,
  championRolePools,
  simulateChampionScenario,
  type ScenarioAction,
  type ScenarioReplacements,
} from "./simulate";

const pools = illustrativeC9RolePools();
const opponentPools = championRolePools(["ornn", "maokai", "ahri", "varus", "rell", "rumble"]);

function run(
  state: SeriesState,
  action: ScenarioAction,
  championId: string,
  replacements?: ScenarioReplacements,
) {
  return simulateChampionScenario({
    state,
    action,
    championId,
    c9RolePools: pools,
    opponentRolePools: opponentPools,
    poolSource: "illustrative-champion-roles",
    replacements,
  });
}

function pickCount(result: ReturnType<typeof run>): number {
  const game = result.hypotheticalState.games.find((candidate) => candidate.gameIndex === result.hypotheticalState.activeGameIndex)!;
  return game.plannedPicks.length + game.opponentPicks.length;
}

describe("legal substitutions", () => {
  it("reproduces the FlyQuest board and never projects eleven spent champions", () => {
    const state = createFlyQuestDemoPlan();
    for (const action of ["use-now", "opponent-takes", "ban"] as const) {
      const blocked = run(state, action, "renekton");
      expect(blocked.projection).toBe("incomplete");
      expect(blocked.spentAfterCurrentGame.length).toBeLessThanOrEqual(10);
      expect(blocked.applicable).toBe(false);
    }
    const preserve = run(state, "preserve", "renekton");
    expect(preserve.spentAfterCurrentGame).toHaveLength(10);
  });

  it("lets Renekton replace K'Sante and returns K'Sante to the future pool", () => {
    const state = createFlyQuestDemoPlan();
    const result = run(state, "use-now", "renekton", { c9: "ksante" });
    const game = result.hypotheticalState.games[0];
    expect(result.projection).toBe("complete");
    expect(game.plannedPicks).toHaveLength(5);
    expect(game.opponentPicks).toHaveLength(5);
    expect(new Set([...game.plannedPicks, ...game.opponentPicks]).size).toBe(10);
    expect(game.plannedPicks).toContain("renekton");
    expect(game.plannedPicks).not.toContain("ksante");
    expect(result.spentAfterCurrentGame).toContain("renekton");
    expect(result.spentAfterCurrentGame).not.toContain("ksante");
    expect(result.releasedChampionIds).toContain("ksante");
    expect(result.consumedChampionIds).toContain("renekton");
    expect(result.spentAfterCurrentGame).toHaveLength(10);
    expect(state.games[0].plannedPicks).toContain("ksante");
  });

  it("lets the opponent replace one of its five picks", () => {
    const result = run(createFlyQuestDemoPlan(), "opponent-takes", "renekton", { opponent: "ornn" });
    expect(result.projection).toBe("complete");
    expect(result.hypotheticalState.games[0].opponentPicks).toContain("renekton");
    expect(result.hypotheticalState.games[0].opponentPicks).not.toContain("ornn");
    expect(result.spentAfterCurrentGame).not.toContain("ornn");
    expect(pickCount(result)).toBe(10);
  });

  it("requires a ban replacement when the ban list is full, and bans never spend", () => {
    const state = createFlyQuestDemoPlan();
    const blocked = run(state, "ban", "viktor");
    expect(blocked.missingPrerequisite).toMatch(/priority bans are full/);
    const result = run(state, "ban", "viktor", { ban: "aatrox" });
    expect(result.hypotheticalState.games[0].priorityBans).toContain("viktor");
    expect(result.hypotheticalState.games[0].priorityBans).not.toContain("aatrox");
    expect(result.spentAfterCurrentGame).not.toContain("viktor");
    expect(result.spentAfterCurrentGame).toHaveLength(10);
  });

  it("rejects spent champions, and asks for a fill when the champion is already picked or banned", () => {
    const spent = { ...createFlyQuestDemoPlan(), spentChampions: ["renekton"] };
    expect(run(spent, "use-now", "renekton").possible).toBe(false);

    const state = createFlyQuestDemoPlan();
    const already = run(state, "opponent-takes", "ksante");
    expect(already.projection).toBe("incomplete");
    expect(already.spentAfterCurrentGame.length).toBeLessThanOrEqual(10);
    const moved = run(state, "opponent-takes", "ksante", { opponent: "ornn", fill: "gnar" });
    expect(moved.hypotheticalState.games[0].opponentPicks).toContain("ksante");
    expect(moved.hypotheticalState.games[0].plannedPicks).toContain("gnar");
    expect(moved.hypotheticalState.games[0].plannedPicks).not.toContain("ksante");
    expect(pickCount(moved)).toBe(10);

    const banned = run(state, "use-now", "aatrox");
    expect(banned.projection).toBe("incomplete");
  });

  it("keeps an incomplete draft labelled partial and does not invent the missing picks", () => {
    const state = updateGamePlan(createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "16.3" }), 1, {
      plannedPicks: ["ksante", "sejuani"],
      opponentPicks: ["ornn"],
    });
    const result = run(state, "use-now", "renekton");
    expect(result.projection).toBe("partial");
    expect(result.spentAfterCurrentGame).toEqual(expect.arrayContaining(["ksante", "sejuani", "ornn", "renekton"]));
    expect(result.spentAfterCurrentGame).toHaveLength(4);
  });

  it("reports a backup branch that names the replaced champion, without editing the original plan", () => {
    const state = createFlyQuestDemoPlan();
    const before = state.games[0].branchIfDenied;
    const result = run(state, "use-now", "nocturne", { c9: "sejuani" });
    expect(result.invalidatedBackupBranches.length).toBeGreaterThan(0);
    expect(state.games[0].branchIfDenied).toEqual(before);
  });

  it("revalidates the latest state and leaves the plan unchanged when apply is refused", () => {
    const state = createFlyQuestDemoPlan();
    const stale = applyChampionScenario({
      state: updateGamePlan(state, 1, { plannedPicks: ["ksante", "sejuani", "azir", "jinx"] }),
      action: "use-now",
      championId: "renekton",
      c9RolePools: pools,
      opponentRolePools: opponentPools,
      poolSource: "illustrative-champion-roles",
      replacements: { c9: "ksante" },
    });
    // A slot opened, but Renekton would leave the five picks without a support.
    expect(stale.applied).toBe(false);
    expect(stale.reason).toMatch(/support|role/i);
    const roleSafe = applyChampionScenario({
      state: updateGamePlan(state, 1, { plannedPicks: ["ksante", "sejuani", "azir", "jinx"] }),
      action: "use-now",
      championId: "braum",
      c9RolePools: pools,
      opponentRolePools: opponentPools,
      poolSource: "illustrative-champion-roles",
    });
    expect(roleSafe.applied).toBe(true);
    expect(roleSafe.state.games[0].plannedPicks).toContain("braum");
    expect(state.games[0].plannedPicks).not.toContain("braum");

    const refused = applyChampionScenario({
      state,
      action: "use-now",
      championId: "renekton",
      c9RolePools: pools,
      opponentRolePools: opponentPools,
      poolSource: "illustrative-champion-roles",
    });
    expect(refused.applied).toBe(false);
    expect(refused.state).toBe(state);

    const applied = applyChampionScenario({
      state,
      action: "use-now",
      championId: "renekton",
      c9RolePools: pools,
      opponentRolePools: opponentPools,
      poolSource: "illustrative-champion-roles",
      replacements: { c9: "ksante" },
    });
    expect(applied.applied).toBe(true);
    expect(applied.state.games[0].plannedPicks).toContain("renekton");
    expect(state.games[0].plannedPicks).toContain("ksante");
  });

  it("does not change a locked game", () => {
    const state = { ...createFlyQuestDemoPlan(), lockedGames: [1] as SeriesState["lockedGames"] };
    const result = run(state, "use-now", "renekton", { c9: "ksante" });
    expect(result.possible).toBe(false);
    expect(result.hypotheticalState).toBe(state);
  });
});
