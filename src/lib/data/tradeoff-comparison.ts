import { isGameLocked } from "@/lib/fearless/locks";
import { analyzeTerminalResilience } from "@/lib/draft/resilience";
import { simulateChampionScenario, type ScenarioResult } from "@/lib/scenario/simulate";
import type { SeriesState } from "@/lib/types";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
} from "./demo-plan";

export interface OpenTradeoffComparison {
  mode: "open";
  keep: ScenarioResult;
  alternative: ScenarioResult;
  fromCurrentPlan: boolean;
}

export interface LockedTradeoffComparison {
  mode: "locked";
  game1JunglerId: string | null;
  jungleOptions: string[];
  uniqueAssignments: number;
  feasible: boolean;
}

export type TradeoffComparison = OpenTradeoffComparison | LockedTradeoffComparison;

function planSignature(state: SeriesState): string {
  return state.games
    .map((game) => [game.priorityBans.join(","), game.plannedPicks.join(","), game.opponentPicks.join(",")].join("|"))
    .join("/");
}

function replacementFor(state: SeriesState, incoming: string): string | undefined {
  const picks = state.games[0]?.plannedPicks ?? [];
  if (picks.includes(incoming) || picks.length < 5) return undefined;
  if (incoming !== BO5_TRADEOFF_CHAMPION_ID && picks.includes(BO5_TRADEOFF_CHAMPION_ID)) {
    return BO5_TRADEOFF_CHAMPION_ID;
  }
  if (incoming !== BO5_TRADEOFF_ALTERNATE_ID && picks.includes(BO5_TRADEOFF_ALTERNATE_ID)) {
    return BO5_TRADEOFF_ALTERNATE_ID;
  }
  const pools = bo5TradeoffRolePools();
  return picks.find((championId) => pools.c9.jungle.includes(championId));
}

function scenarioFor(state: SeriesState, championId: string): ScenarioResult {
  const pools = bo5TradeoffRolePools();
  const replacement = replacementFor(state, championId);
  return simulateChampionScenario({
    state: { ...state, activeGameIndex: 1 },
    action: "use-now",
    championId,
    c9RolePools: pools.c9,
    opponentRolePools: pools.opponent,
    poolSource: "illustrative-champion-roles",
    replacements: replacement ? { c9: replacement } : undefined,
    reserveFuturePicks: true,
  });
}

/** Compare the two Game 1 junglers against the series the coach is actually editing. */
export function compareTradeoffFromState(state: SeriesState): TradeoffComparison {
  const pools = bo5TradeoffRolePools();
  if (isGameLocked(state, 1)) {
    const activeGame = state.games.find((game) => game.gameIndex === state.activeGameIndex);
    // Picks in the game being drafted are not spent yet, but they are already
    // unavailable to the other side and cannot be counted as remaining options.
    const currentPicks = activeGame && !isGameLocked(state, activeGame.gameIndex)
      ? [...activeGame.plannedPicks, ...activeGame.opponentPicks]
      : [];
    const reserved = state.games
      .filter((game) => game.gameIndex > state.activeGameIndex && game.gameIndex <= 5)
      .flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]);
    const terminalBans = state.games.find((game) => game.gameIndex === 5)?.priorityBans ?? [];
    const resilience = analyzeTerminalResilience({
      gameIndex: 5,
      pools: pools.c9,
      unavailableChampionIds: [...state.spentChampions, ...currentPicks],
      reservedChampionIds: reserved,
      bannedChampionIds: terminalBans,
      opponentChampionIds: Object.values(pools.opponent).flat(),
    });
    const jungle = resilience.roles.find((role) => role.role === "jungle");
    const game1 = state.games[0];
    return {
      mode: "locked",
      game1JunglerId:
        game1?.plannedPicks.find((championId) => pools.c9.jungle.includes(championId)) ?? null,
      jungleOptions: jungle?.options ?? [],
      uniqueAssignments: resilience.uniqueAssignments,
      feasible: resilience.feasible,
    };
  }

  return {
    mode: "open",
    keep: scenarioFor(state, BO5_TRADEOFF_CHAMPION_ID),
    alternative: scenarioFor(state, BO5_TRADEOFF_ALTERNATE_ID),
    fromCurrentPlan: planSignature(state) !== planSignature(createBo5TradeoffPlan()),
  };
}
