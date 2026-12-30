import { gameBans } from "@/lib/fearless/bans";
import { championName } from "@/lib/data/champions";
import { diagnoseRoleConflict } from "@/lib/draft/conflict";
import { evaluateJointFeasibility } from "@/lib/draft/joint-feasibility";
import { analyzeAssignedResilience } from "@/lib/draft/resilience";
import { isGameLocked } from "@/lib/fearless/locks";
import { simulateChampionScenario, type ScenarioResult } from "@/lib/scenario/simulate";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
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
  assignedChampionIds: string[];
  assignedJungleId: string | null;
  openRoleCount: number;
  uncoveredRoles: CompetitiveRole[];
  conflictExplanation: string | null;
}

export type TradeoffComparison = OpenTradeoffComparison | LockedTradeoffComparison;

export interface Game5Outlook {
  game1JunglerId: string | null;
  jungleOptions: string[];
  uniqueAssignments: number;
  feasible: boolean;
  assignedChampionIds: string[];
  assignedJungleId: string | null;
  openRoleCount: number;
  uncoveredRoles: CompetitiveRole[];
  conflictExplanation: string | null;
}

function planSignature(state: SeriesState): string {
  return state.games
    .map((game) => [gameBans(game).join(","), game.plannedPicks.join(","), game.opponentPicks.join(",")].join("|"))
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

function game1JunglerId(state: SeriesState): string | null {
  const pools = bo5TradeoffRolePools();
  return state.games[0]?.plannedPicks.find((championId) => pools.c9.jungle.includes(championId)) ?? null;
}

/**
 * Shared Game 5 context. The viewed tab is navigation only.
 * Locked earlier picks are spent. Unlocked earlier picks are projected spends.
 * Game 5 C9 selections stay assigned. Game 5 opponent picks and bans stay unavailable.
 */
export function game5AnalysisContext(state: SeriesState): {
  assignedChampionIds: string[];
  unavailableChampionIds: string[];
  bannedChampionIds: string[];
  projected: boolean;
} {
  const game5 = state.games.find((game) => game.gameIndex === 5);
  const earlier = state.games.filter((game) => game.gameIndex < 5);
  const projected = earlier.some((game) => !isGameLocked(state, game.gameIndex));
  const earlierPicks = earlier.flatMap((game) => {
    if (isGameLocked(state, game.gameIndex)) return [...game.plannedPicks, ...game.opponentPicks];
    return [...game.plannedPicks, ...game.opponentPicks];
  });
  return {
    assignedChampionIds: [...(game5?.plannedPicks ?? [])],
    unavailableChampionIds: [...earlierPicks, ...(game5?.opponentPicks ?? [])],
    bannedChampionIds: game5 ? gameBans(game5) : [],
    projected,
  };
}

/**
 * Game 5 outlook for the series being edited.
 * Viewing another game does not change this result.
 */
export function analyzeGame5Outlook(state: SeriesState): Game5Outlook {
  const pools = bo5TradeoffRolePools();
  const context = game5AnalysisContext(state);
  const assigned = analyzeAssignedResilience({
    pools: pools.c9,
    assignedChampionIds: context.assignedChampionIds,
    unavailableChampionIds: context.unavailableChampionIds,
    reservedChampionIds: [],
    bannedChampionIds: context.bannedChampionIds,
  });
  const jungleOptions = assigned.backupJungleOptions.filter((championId) => {
    const nextAssigned = assigned.assignedJungleId
      ? [...assigned.assignedChampionIds.filter((id) => id !== assigned.assignedJungleId), championId]
      : [...assigned.assignedChampionIds, championId];
    if (nextAssigned.length > 5) return false;
    return analyzeAssignedResilience({
      pools: pools.c9,
      assignedChampionIds: nextAssigned,
      unavailableChampionIds: context.unavailableChampionIds,
      bannedChampionIds: context.bannedChampionIds,
    }).feasible;
  });
  const diagnosis = diagnoseRoleConflict({
    pools: pools.c9,
    assignedChampionIds: context.assignedChampionIds,
    unavailableChampionIds: context.unavailableChampionIds,
    bannedChampionIds: context.bannedChampionIds,
    label: "Game 5",
  });
  const game5 = state.games.find((game) => game.gameIndex === 5);
  const joint = evaluateJointFeasibility({
    c9Picks: context.assignedChampionIds,
    opponentPicks: game5?.opponentPicks ?? [],
    c9Pools: pools.c9,
    opponentPools: pools.opponent,
    unavailableChampionIds: context.unavailableChampionIds.filter((id) => !(game5?.opponentPicks ?? []).includes(id)),
    bannedChampionIds: context.bannedChampionIds,
    label: "Game 5",
  });
  const feasible = assigned.feasible && joint.feasible;
  return {
    game1JunglerId: game1JunglerId(state),
    jungleOptions,
    uniqueAssignments: assigned.uniqueAssignments,
    feasible,
    assignedChampionIds: assigned.assignedChampionIds,
    assignedJungleId: assigned.assignedJungleId,
    openRoleCount: assigned.assignedChampionIds.length === 0 ? 5 : assigned.openRoleCount,
    uncoveredRoles: feasible ? [] : (diagnosis.feasible ? joint.roles : diagnosis.uncoveredRoles),
    conflictExplanation: feasible ? null : (diagnosis.feasible ? joint.explanation : diagnosis.explanation),
  };
}

export function formatGame5Outlook(outlook: Game5Outlook): string {
  if (outlook.assignedChampionIds.length === 0) {
    const jungle = outlook.jungleOptions.map(championName).join(", ") || "none";
    const tail = outlook.feasible
      ? `${outlook.uniqueAssignments} distinct five-role assignment${outlook.uniqueAssignments === 1 ? "" : "s"} remain.`
      : "The remaining pools cannot cover five roles.";
    return `Game 5 jungle options under the current series: ${jungle}. ${tail}`;
  }

  const jungle = outlook.assignedJungleId
    ? `Game 5 jungle is ${championName(outlook.assignedJungleId)}.`
    : "Game 5 jungle is still open.";
  let completions: string;
  if (!outlook.feasible) {
    completions = "The current picks cannot cover five roles.";
  } else if (outlook.openRoleCount === 0) {
    completions = "Current composition covers five roles.";
  } else {
    const roleLabel = outlook.openRoleCount === 4
      ? "other four roles"
      : `other ${outlook.openRoleCount} role${outlook.openRoleCount === 1 ? "" : "s"}`;
    completions = `${outlook.uniqueAssignments} completion${outlook.uniqueAssignments === 1 ? "" : "s"} remain for the ${roleLabel}.`;
  }
  const backups = outlook.jungleOptions.length === 0
    ? "No backup jungler remains."
    : `Backup jungler${outlook.jungleOptions.length === 1 ? "" : "s"}: ${outlook.jungleOptions.map(championName).join(", ")}.`;
  return `${jungle} ${completions} ${backups}`;
}

/** Compare the two Game 1 junglers against the series the coach is actually editing. */
export function compareTradeoffFromState(state: SeriesState): TradeoffComparison {
  if (isGameLocked(state, 1)) {
    const outlook = analyzeGame5Outlook(state);
    return {
      mode: "locked",
      ...outlook,
    };
  }

  return {
    mode: "open",
    keep: scenarioFor(state, BO5_TRADEOFF_CHAMPION_ID),
    alternative: scenarioFor(state, BO5_TRADEOFF_ALTERNATE_ID),
    fromCurrentPlan: planSignature(state) !== planSignature(createBo5TradeoffPlan()),
  };
}
