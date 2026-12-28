import { describe, expect, it } from "vitest";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import type { SeriesState } from "@/lib/types";
import type { PlayerProfile } from "@/lib/insights/players";
import { analyzeRoleFeasibility, type RolePools } from "./feasibility";
import {
  applyChampionScenario,
  championRolePools,
  illustrativeC9RolePools,
  naiveRoleOptionCount,
  observedRolePoolsFromProfiles,
  simulateChampionScenario,
  type ScenarioAction,
} from "./simulate";

function poolsWithFourPerRole(topIds = ["target", "top-2", "top-3", "top-4"]): RolePools {
  return {
    top: topIds,
    jungle: ["j-1", "j-2", "j-3", "j-4"],
    mid: ["m-1", "m-2", "m-3", "m-4"],
    bot: ["b-1", "b-2", "b-3", "b-4"],
    support: ["s-1", "s-2", "s-3", "s-4"],
  };
}

function baseState(): SeriesState {
  let state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "16.3" });
  state = updateGamePlan(state, 1, {
    plannedPicks: ["c9-pick-a", "c9-pick-b"],
    opponentPicks: ["opponent-pick"],
    priorityBans: ["banned-only"],
  });
  state = updateGamePlan(state, 2, {
    plannedPicks: ["future-anchor", "target"],
  });
  return state;
}

function scenario(state: SeriesState, action: ScenarioAction, championId = "target") {
  return simulateChampionScenario({
    state,
    action,
    championId,
    c9RolePools: poolsWithFourPerRole(),
    opponentRolePools: poolsWithFourPerRole(["target", "opp-top-2", "opp-top-3", "opp-top-4"]),
    poolSource: "grid-player-observed",
  });
}

describe("Fearless series counterfactuals", () => {
  it("spends either side's picks but never a ban, and isolates each branch from the source state", () => {
    const state = baseState();
    const originalPicks = [...state.games[0].plannedPicks];
    const useNow = scenario(state, "use-now");
    const opponentTakes = scenario(state, "opponent-takes");
    const ban = scenario(state, "ban");
    const preserve = scenario(state, "preserve");

    expect(useNow.possible).toBe(true);
    expect(useNow.hypotheticalState.games[0].plannedPicks).toContain("target");
    expect(opponentTakes.hypotheticalState.games[0].opponentPicks).toContain("target");
    expect(useNow.spentAfterCurrentGame).toContain("target");
    expect(opponentTakes.spentAfterCurrentGame).toContain("target");
    expect(ban.hypotheticalState.games[0].priorityBans).toContain("target");
    expect(ban.spentAfterCurrentGame).not.toContain("target");
    expect(preserve.spentAfterCurrentGame).not.toContain("target");
    expect(preserve.assumptions.join(" ")).toMatch(/opponent can still select it in a later game/i);
    expect(state.games[0].plannedPicks).toEqual(originalPicks);
    expect(state.games[0].plannedPicks).not.toContain("target");
  });

  it("exposes a role bottleneck and compares correct matching against naive option counts", () => {
    const state = baseState();
    const pools = poolsWithFourPerRole();
    const preserved = scenario(state, "preserve");
    const used = scenario(state, "use-now");

    expect(preserved.c9Feasibility.maxCoveredSlots).toBe(20);
    expect(used.c9Feasibility.maxCoveredSlots).toBe(19);
    expect(used.c9Feasibility.perRole.top.shortage).toBe(1);
    expect(used.c9Feasibility.criticalChampionIds).toContain("top-2");
    expect(
      analyzeRoleFeasibility({ rolePools: pools, gamesRemaining: 4 }).maxCoveredSlots,
    ).toBe(20);
    expect(used.bottleneckNotes.join(" ")).toMatch(/top/i);
  });

  it("reports future draft and backup conflicts without deleting the user's plan", () => {
    const state = baseState();
    const result = scenario(state, "use-now");
    const conflicts = result.futurePlanConflicts.find((entry) => entry.gameIndex === 2);

    expect(conflicts?.added.map((issue) => issue.kind)).toContain("spent-pick");
    expect(result.invalidatedBackupBranches).toHaveLength(0);
    expect(state.games[1].plannedPicks).toEqual(["future-anchor", "target"]);

    const branchState = updateGamePlan(state, 2, {
      plannedPicks: ["future-anchor"],
      branchIfDenied: [{ denied: "future-anchor", replaceWith: "target" }],
    });
    const branchResult = scenario(branchState, "use-now");
    expect(branchResult.invalidatedBackupBranches).toHaveLength(1);
    expect(branchState.games[1].branchIfDenied).toEqual([
      { denied: "future-anchor", replaceWith: "target" },
    ]);
  });

  it("preserve removes the hypothetical pick but does not reserve a champion already spent", () => {
    let state = baseState();
    state = updateGamePlan(state, 1, { plannedPicks: ["target", "c9-pick-b"] });
    const result = scenario(state, "preserve");
    expect(result.hypotheticalState.games[0].plannedPicks).not.toContain("target");
    expect(result.spentAfterCurrentGame).not.toContain("target");
    expect(result.possible).toBe(true);
    expect(result.projection).toBe("incomplete");
    expect(result.missingPrerequisite).toMatch(/already selected/);

    const spent = { ...state, spentChampions: ["target"] };
    expect(scenario(spent, "preserve").possible).toBe(false);
  });

  it("blocks counterfactual application on locked games and uses engine mutations when legal", () => {
    const state = { ...baseState(), lockedGames: [1] as SeriesState["lockedGames"] };
    const blocked = applyChampionScenario({
      state,
      action: "use-now",
      championId: "target",
      c9RolePools: poolsWithFourPerRole(),
      opponentRolePools: poolsWithFourPerRole(),
      poolSource: "grid-player-observed",
    });
    expect(blocked.applied).toBe(false);
    expect(blocked.state).toBe(state);

    const editable = baseState();
    const applied = applyChampionScenario({
      state: editable,
      action: "use-now",
      championId: "target",
      c9RolePools: poolsWithFourPerRole(),
      opponentRolePools: poolsWithFourPerRole(),
      poolSource: "grid-player-observed",
    });
    expect(applied.applied).toBe(true);
    expect(applied.state.games[0].plannedPicks).toContain("target");
    expect(editable.games[0].plannedPicks).not.toContain("target");
  });

  it("uses only current-roster observed champion-role evidence to make team pools", () => {
    const profile = (
      name: string,
      options: { currentRoster?: boolean; champions?: PlayerProfile["champions"] } = {},
    ): PlayerProfile => ({
      name,
      games: 4,
      seriesCount: 2,
      lastSeen: "2026-03-01",
      currentRoster: options.currentRoster ?? true,
      primaryRole: "top",
      roleSource: "box-score",
      roleAgreement: { matches: 4, sampleSize: 4 },
      classifiedGames: 4,
      concentration: { topThreeGames: 4, sampleSize: 4 },
      champions: options.champions ?? [{
        championId: "flex",
        games: 4,
        seriesCount: 2,
        game1: 2,
        later: 2,
        lastPatch: "16.3",
        roleEvidence: [
          { role: "top", games: 2, seriesCount: 1, boxScoreGames: 2, championInferredGames: 0 },
          { role: "mid", games: 2, seriesCount: 1, boxScoreGames: 0, championInferredGames: 2 },
        ],
      }],
      replacementWhenUnavailable: null,
    });
    const profiles = [
      profile("Current"),
      profile("Former", { currentRoster: false, champions: [{
        championId: "not-current",
        games: 9,
        seriesCount: 4,
        game1: 4,
        later: 5,
        lastPatch: "16.3",
        roleEvidence: [{ role: "jungle", games: 9, seriesCount: 4, boxScoreGames: 9, championInferredGames: 0 }],
      }] }),
    ];

    const rolePools = observedRolePoolsFromProfiles(profiles);
    expect(rolePools.top).toEqual(["flex"]);
    expect(rolePools.mid).toEqual(["flex"]);
    expect(rolePools.jungle).toEqual([]);
  });

  it("uses the actual remaining number of games for Bo3 and Bo5 plans", () => {
    const bo3 = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "16.3" });
    const bo5 = baseState();
    const bo3Result = simulateChampionScenario({
      state: bo3,
      action: "preserve",
      championId: "target",
      c9RolePools: poolsWithFourPerRole(),
      opponentRolePools: poolsWithFourPerRole(),
      poolSource: "grid-player-observed",
    });
    const bo5Result = scenario(bo5, "preserve");
    expect(bo3Result.futureGames).toBe(2);
    expect(bo3Result.c9Feasibility.totalSlots).toBe(10);
    expect(bo5Result.futureGames).toBe(4);
    expect(bo5Result.c9Feasibility.totalSlots).toBe(20);
  });
});
describe("naive pool counting versus matching", () => {
  it("over-counts when one flex champion is the only option for two roles", () => {
    const pools: RolePools = { top: ["flex"], jungle: ["flex"], mid: ["m"], bot: ["b"], support: ["s"] };
    const feasibility = analyzeRoleFeasibility({ rolePools: pools, gamesRemaining: 1 });
    expect(naiveRoleOptionCount(feasibility)).toBe(5);
    expect(feasibility.maxCoveredSlots).toBe(4);
    expect(feasibility.feasible).toBe(false);
  });

  it("builds fallback pools from curated role tags without guessing untagged champions", () => {
    const pools = championRolePools(["jayce", "not-tagged", "rakan"]);
    expect(pools.top).toEqual(["jayce"]);
    expect(pools.mid).toEqual(["jayce"]);
    expect(pools.support).toEqual(["rakan"]);
    expect(Object.values(pools).flat()).not.toContain("not-tagged");
    expect(illustrativeC9RolePools().mid).toContain("azir");
  });
});

describe("scenario branches for an already planned C9 pick", () => {
  it("compares opponent-takes and ban from the same base instead of rejecting them", () => {
    const state = updateGamePlan(baseState(), 1, { plannedPicks: ["target", "c9-pick-b"] });
    const takes = scenario(state, "opponent-takes");
    const ban = scenario(state, "ban");
    const useNow = scenario(state, "use-now");

    expect(takes.possible).toBe(true);
    expect(takes.hypotheticalState.games[0].plannedPicks).not.toContain("target");
    expect(takes.hypotheticalState.games[0].opponentPicks).toContain("target");
    expect(ban.possible).toBe(true);
    expect(ban.hypotheticalState.games[0].plannedPicks).not.toContain("target");
    expect(ban.hypotheticalState.games[0].priorityBans).toContain("target");
    expect(useNow.changedPlan).toBe(false);
    expect(state.games[0].plannedPicks).toEqual(["target", "c9-pick-b"]);
  });
});

describe("observed pool depth threshold", () => {
  it("keeps only champions repeated in a role at least the requested number of games", () => {
    const profile: PlayerProfile = {
      name: "Bot",
      games: 5,
      seriesCount: 3,
      lastSeen: "2026-03-01",
      currentRoster: true,
      primaryRole: "bot",
      roleSource: "box-score",
      roleAgreement: { matches: 5, sampleSize: 5 },
      classifiedGames: 5,
      concentration: { topThreeGames: 5, sampleSize: 5 },
      champions: [
        { championId: "ezreal", games: 3, seriesCount: 2, game1: 1, later: 2, lastPatch: "16.3", roleEvidence: [{ role: "bot", games: 3, seriesCount: 2, boxScoreGames: 0, championInferredGames: 3 }] },
        { championId: "jhin", games: 2, seriesCount: 1, game1: 1, later: 1, lastPatch: "16.3", roleEvidence: [{ role: "bot", games: 2, seriesCount: 1, boxScoreGames: 0, championInferredGames: 2 }] },
      ],
      replacementWhenUnavailable: null,
    };
    expect(observedRolePoolsFromProfiles([profile]).bot).toEqual(["ezreal", "jhin"]);
    expect(observedRolePoolsFromProfiles([profile], 3).bot).toEqual(["ezreal"]);
  });
});

describe("comparison-only branches", () => {
  it("still compares spending when the target list is full, but refuses to apply", () => {
    const state = updateGamePlan(baseState(), 1, { opponentPicks: ["o1", "o2", "o3", "o4", "o5"] });
    const takes = scenario(state, "opponent-takes");
    expect(takes.applicable).toBe(false);
    expect(takes.projection).toBe("incomplete");
    expect(takes.missingPrerequisite).toMatch(/opponent picks are full \(5\/5\)/);
    expect(takes.spentAfterCurrentGame).not.toContain("target");
    expect(takes.spentAfterCurrentGame.length).toBeLessThanOrEqual(10);
    const applied = applyChampionScenario({
      state,
      action: "opponent-takes",
      championId: "target",
      c9RolePools: poolsWithFourPerRole(),
      opponentRolePools: poolsWithFourPerRole(),
      poolSource: "grid-player-observed",
    });
    expect(applied.applied).toBe(false);
    expect(applied.state).toBe(state);
  });
});
