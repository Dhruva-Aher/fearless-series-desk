import { describe, expect, it } from "vitest";
import { createEmptySeries } from "@/lib/fearless/engine";
import { createBo5TradeoffPlan, bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { lockGame } from "@/lib/fearless/locks";
import { selectCoachingDecision } from "./decision";
import type { TendencyPack } from "@/lib/types";

const pack: TendencyPack = {
  opponentId: "fly",
  patchFilter: "all",
  matchCount: 32,
  dateRange: { from: "2025-02-03", to: "2026-08-16" },
  topBans: [{ championId: "ziggs", count: 14, sampleSize: 32, rate: 14 / 32, byGameIndex: {} }],
  topPicks: [{ championId: "rumble", count: 6, sampleSize: 32, rate: 6 / 32, byGameIndex: {} }],
  blindPriorities: [],
  answersAfterBan: [],
  gameIndexShiftNotes: [],
};

describe("coaching decision selector", () => {
  it("does not recommend a Game 5 preservation on a fresh Bo3", () => {
    const decision = selectCoachingDecision({
      state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      rankingsReady: true,
    });
    expect(decision.headline).not.toMatch(/Game 5|Sejuani|Kindred/);
    expect(decision.category).toBe("historical-tendency");
    expect(decision.championIds).toEqual(["ziggs"]);
  });

  it("uses an opponent-specific preparation decision on a fresh Bo5", () => {
    const decision = selectCoachingDecision({
      state: createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" }),
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      rankingsReady: true,
    });
    expect(decision.headline).toContain("FlyQuest");
    expect(decision.headline).not.toContain("Sejuani");
  });

  it("abstains when historical evidence is weak", () => {
    const decision = selectCoachingDecision({
      state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
      opponentName: "FlyQuest",
      pack: { ...pack, matchCount: 2, topBans: [{ championId: "ziggs", count: 1, sampleSize: 2, rate: 0.5, byGameIndex: {} }] },
      patchLabel: "Patch 15.22",
      rankingsReady: true,
    });
    expect(decision.category).toBe("insufficient-evidence");
  });

  it("does not recommend changing a locked Game 1", () => {
    const pools = bo5TradeoffRolePools();
    let state = createBo5TradeoffPlan();
    state = lockGame(state, 1, { c9Pools: pools.c9, opponentPools: pools.opponent });
    const decision = selectCoachingDecision({
      state,
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: pools,
      rankingsReady: true,
    });
    expect(decision.headline).not.toMatch(/Keep Sejuani|taking Kindred/);
    expect(decision.actionLabel).not.toMatch(/Game 1/);
  });

  it("reports a completed Game 5 composition from the series, not the viewed tab", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    state = {
      ...state,
      activeGameIndex: 4,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"], opponentPicks: ["irelia", "kindred", "ryze", "caitlyn", "thresh"] }
        : game),
    };
    const decision = selectCoachingDecision({
      state,
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: pools,
      rankingsReady: true,
    });
    expect(decision.gameIndex).toBe(5);
    expect(decision.headline).toContain("Graves");
    expect(decision.headline).not.toMatch(/depends on Kindred/i);
  });

  it("does not treat an assigned jungler as a dependency on its backup", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    state = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5 ? { ...game, plannedPicks: ["graves"] } : game),
    };
    const decision = selectCoachingDecision({
      state,
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: pools,
      rankingsReady: true,
    });
    expect(decision.headline).not.toMatch(/depends on Kindred/i);
  });

  it("keeps the open-game joint check when another tab is viewed", () => {
    const pools = bo5TradeoffRolePools();
    const state = {
      ...createBo5TradeoffPlan(),
      activeGameIndex: 5 as const,
    };
    const decision = selectCoachingDecision({
      state,
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: pools,
      rankingsReady: true,
    });
    expect(decision.category).not.toBe("role-conflict");
    expect(decision.headline).not.toMatch(/Game 5 cannot cover/);
  });

  it("reports a joint pool conflict instead of a C9-only feasible call", () => {
    const decision = selectCoachingDecision({
      state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: {
        c9: { top: ["ksante"], jungle: ["vi"], mid: ["azir"], bot: ["jinx"], support: ["lulu"] },
        opponent: { top: ["ornn"], jungle: ["vi"], mid: ["ahri"], bot: ["varus"], support: ["rell"] },
      },
      rankingsReady: true,
    });
    expect(decision.category).toBe("role-conflict");
    expect(decision.explanation).toMatch(/Both teams require Vi for jungle/);
  });

  it("names the support shortage after Lulu is banned", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    state = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? {
            ...game,
            priorityBans: ["lulu"],
            plannedPicks: ["renekton", "graves", "leblanc", "aphelios"],
            opponentPicks: ["irelia", "kindred", "ryze", "caitlyn", "thresh"],
          }
        : game),
    };
    const decision = selectCoachingDecision({
      state,
      opponentName: "FlyQuest",
      pack,
      patchLabel: "All patches",
      exercisePools: pools,
      rankingsReady: true,
    });
    expect(decision.category).toBe("future-invalid");
    expect(decision.role).toBe("support");
    expect(decision.headline).toMatch(/support/i);
    expect(decision.actionLabel).not.toMatch(/jungle/i);
  });
});
