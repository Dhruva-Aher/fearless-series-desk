import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";
import { assignRoles, remainingRoleOptions } from "./composition";

export interface RoleResilience {
  role: CompetitiveRole;
  options: string[];
  optionCount: number;
  soleChampionId: string | null;
  contestedChampionIds: string[];
  flexChampionIds: string[];
}

export interface TerminalResilience {
  gameIndex: number;
  feasible: boolean;
  uniqueAssignments: number;
  roles: RoleResilience[];
  bottlenecks: RoleResilience[];
  criticalChampionIds: string[];
  explanations: string[];
}

function countAssignments(
  pools: RolePools,
  available: readonly string[],
  required: readonly string[] = [],
): number {
  // Count perfect role assignments without reusing a champion. Every live
  // champion stays in the search; dropping a suffix would under-count later roles.
  // Required champions are already on the board, so a completion must use each one.
  const champions = new Set(available);
  const mustUse = Array.from(new Set(required));
  let count = 0;
  function search(roleIndex: number, used: Set<string>): void {
    if (roleIndex === COMPETITIVE_ROLES.length) {
      if (mustUse.every((championId) => used.has(championId))) count += 1;
      return;
    }
    const role = COMPETITIVE_ROLES[roleIndex];
    for (const championId of pools[role] ?? []) {
      if (!champions.has(championId) || used.has(championId)) continue;
      used.add(championId);
      search(roleIndex + 1, used);
      used.delete(championId);
    }
  }
  search(0, new Set());
  return count;
}

export interface AssignedResilience {
  feasible: boolean;
  uniqueAssignments: number;
  assignedChampionIds: string[];
  assignedJungleId: string | null;
  openRoleCount: number;
  backupJungleOptions: string[];
}

/**
 * Score the draft currently on the board. C9's selections stay assigned to this
 * composition. Only spent, banned, reserved, and opponent-selected champions
 * are unavailable. Unselected legal champions can still fill open roles, and
 * unused junglers are reported separately as backups.
 */
export function analyzeAssignedResilience(input: {
  pools: RolePools;
  assignedChampionIds: readonly string[];
  unavailableChampionIds: readonly string[];
  reservedChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
}): AssignedResilience {
  const assignedChampionIds = Array.from(new Set(input.assignedChampionIds.filter(Boolean)));
  const blocked = new Set([
    ...input.unavailableChampionIds,
    ...(input.reservedChampionIds ?? []),
    ...(input.bannedChampionIds ?? []),
  ]);
  const assignedBlocked = assignedChampionIds.some((championId) => blocked.has(championId));
  const available = Array.from(
    new Set(COMPETITIVE_ROLES.flatMap((role) => input.pools[role] ?? [])),
  ).filter((championId) => championId && !blocked.has(championId) && !assignedChampionIds.includes(championId));
  const live = assignedBlocked ? [] : [...assignedChampionIds, ...available];
  const assignedRoles = assignRoles(assignedChampionIds, input.pools);
  const uniqueAssignments = assignedBlocked ? 0 : countAssignments(input.pools, live, assignedChampionIds);
  const backupJungleOptions = (input.pools.jungle ?? [])
    .filter((championId) => championId && !blocked.has(championId) && !assignedChampionIds.includes(championId))
    .filter((championId, index, all) => all.indexOf(championId) === index)
    .sort((a, b) => a.localeCompare(b));

  return {
    feasible: uniqueAssignments > 0,
    uniqueAssignments,
    assignedChampionIds,
    assignedJungleId: assignedRoles.find((row) => row.role === "jungle")?.championId ?? null,
    openRoleCount: Math.max(0, COMPETITIVE_ROLES.length - assignedRoles.length),
    backupJungleOptions,
  };
}

export function analyzeTerminalResilience(input: {
  gameIndex: number;
  pools: RolePools;
  unavailableChampionIds: readonly string[];
  reservedChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
  opponentChampionIds?: readonly string[];
}): TerminalResilience {
  const options = remainingRoleOptions(input);
  const live = Array.from(new Set(COMPETITIVE_ROLES.flatMap((role) => options[role])));
  const opponent = new Set(input.opponentChampionIds ?? []);
  const flex = new Set(
    live.filter((championId) => COMPETITIVE_ROLES.filter((role) => options[role].includes(championId)).length > 1),
  );
  const roles: RoleResilience[] = COMPETITIVE_ROLES.map((role) => {
    const roleOptions = options[role];
    return {
      role,
      options: roleOptions,
      optionCount: roleOptions.length,
      soleChampionId: roleOptions.length === 1 ? roleOptions[0] : null,
      contestedChampionIds: roleOptions.filter((id) => opponent.has(id)),
      flexChampionIds: roleOptions.filter((id) => flex.has(id)),
    };
  });
  const assignments = assignRoles(live, input.pools);
  const feasible = assignments.length === 5;
  const uniqueAssignments = feasible ? countAssignments(input.pools, live) : 0;
  const criticalChampionIds = live.filter((championId) => {
    const reduced = live.filter((id) => id !== championId);
    return feasible && assignRoles(reduced, input.pools).length < 5;
  });
  const explanations: string[] = [];
  for (const role of roles) {
    const label = role.role === "bot" ? "bot" : role.role;
    if (role.optionCount === 0) {
      explanations.push(`Game ${input.gameIndex} ${label} has no remaining champion under these pools.`);
    } else if (role.optionCount === 1) {
      explanations.push(
        `Game ${input.gameIndex} ${label} has exactly one remaining option: ${championName(role.soleChampionId!)}.${role.contestedChampionIds.length > 0 ? " The opponent pool can also take that champion." : ""}`,
      );
    } else {
      const shared = role.flexChampionIds.length > 0
        ? ` ${role.flexChampionIds.map(championName).join(", ")} also covers another role, so the names are not independent.`
        : " These options do not share a flex champion with another role.";
      explanations.push(`Game ${input.gameIndex} ${label} has ${role.optionCount} remaining options: ${role.options.map(championName).join(", ")}.${shared}`);
    }
  }
  if (feasible) {
    explanations.push(
      `Game ${input.gameIndex} has ${uniqueAssignments} distinct five-role assignment${uniqueAssignments === 1 ? "" : "s"} under these remaining champions. Feasibility is not a prediction of the match result.`,
    );
  }
  return {
    gameIndex: input.gameIndex,
    feasible,
    uniqueAssignments,
    roles,
    bottlenecks: roles.filter((role) => role.optionCount <= 1),
    criticalChampionIds,
    explanations,
  };
}

export function contestChampion(
  resilience: TerminalResilience,
  championId: string,
  pools: RolePools,
  unavailableChampionIds: readonly string[],
  reservedChampionIds: readonly string[] = [],
  bannedChampionIds: readonly string[] = [],
): TerminalResilience {
  return analyzeTerminalResilience({
    gameIndex: resilience.gameIndex,
    pools,
    unavailableChampionIds: [...unavailableChampionIds, championId],
    reservedChampionIds,
    bannedChampionIds,
  });
}
