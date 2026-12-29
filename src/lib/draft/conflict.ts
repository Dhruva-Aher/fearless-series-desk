import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";
import { assignRoles, type LockedRoleAssignment } from "./composition";

function rolesFor(championId: string, pools: RolePools): CompetitiveRole[] {
  return COMPETITIVE_ROLES.filter((role) => (pools[role] ?? []).includes(championId));
}

function matchOpenRoles(
  openRoles: readonly CompetitiveRole[],
  championIds: readonly string[],
  pools: RolePools,
): boolean {
  const owner = new Map<CompetitiveRole, string>();

  function place(championId: string, seen: Set<CompetitiveRole>): boolean {
    for (const role of rolesFor(championId, pools)) {
      if (!openRoles.includes(role) || seen.has(role)) continue;
      seen.add(role);
      const occupant = owner.get(role);
      if (!occupant || place(occupant, seen)) {
        owner.set(role, championId);
        return true;
      }
    }
    return false;
  }

  for (const championId of championIds) place(championId, new Set());
  return openRoles.every((role) => owner.has(role));
}

/** True when the mandatory champions can still be part of a five-role assignment. */
export function canCompleteWithMandatory(input: {
  pools: RolePools;
  assignedChampionIds?: readonly string[];
  availableChampionIds: readonly string[];
  lockedAssignments?: readonly LockedRoleAssignment[];
}): boolean {
  const locks = input.lockedAssignments ?? [];
  const assigned = unique([...(input.assignedChampionIds ?? []), ...locks.map((lock) => lock.championId)]);
  const available = new Set(unique(input.availableChampionIds));
  if (assigned.some((id) => !available.has(id))) return false;
  if (assigned.length > 5) return false;
  if (assigned.length > 0 && assignRoles(assigned, input.pools, locks).length !== assigned.length) return false;

  const lockByChampion = new Map(locks.map((lock) => [lock.championId, lock.role]));
  const others = [...available].filter((id) => !assigned.includes(id)).sort((a, b) => a.localeCompare(b));

  function placeMandatory(index: number, usedRoles: Set<CompetitiveRole>, usedChampions: Set<string>): boolean {
    if (index >= assigned.length) {
      const openRoles = COMPETITIVE_ROLES.filter((role) => !usedRoles.has(role));
      const unused = others.filter((id) => !usedChampions.has(id));
      return matchOpenRoles(openRoles, unused, input.pools);
    }
    const championId = assigned[index];
    const lockedRole = lockByChampion.get(championId);
    const candidateRoles = lockedRole ? [lockedRole] : rolesFor(championId, input.pools);
    for (const role of candidateRoles) {
      if (usedRoles.has(role)) continue;
      if (!(input.pools[role] ?? []).includes(championId)) continue;
      usedRoles.add(role);
      usedChampions.add(championId);
      if (placeMandatory(index + 1, usedRoles, usedChampions)) return true;
      usedRoles.delete(role);
      usedChampions.delete(championId);
    }
    return false;
  }

  return placeMandatory(0, new Set(), new Set());
}

export interface HallWitness {
  roles: CompetitiveRole[];
  championIds: string[];
  shortfall: number;
  explanation: string;
}

function unique(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function neighborhood(roles: readonly CompetitiveRole[], pools: RolePools, available: ReadonlySet<string>): string[] {
  const found = new Set<string>();
  for (const role of roles) {
    for (const championId of pools[role] ?? []) {
      if (available.has(championId)) found.add(championId);
    }
  }
  return [...found];
}

/**
 * Smallest Hall deficiency among role subsets. A negative surplus is a
 * machine-checkable witness that those roles cannot all be filled.
 */
export function hallWitness(
  pools: RolePools,
  availableChampionIds: readonly string[],
  requiredRoles: readonly CompetitiveRole[] = COMPETITIVE_ROLES,
): HallWitness | null {
  const available = new Set(unique(availableChampionIds));
  let best: HallWitness | null = null;
  const roles = [...requiredRoles];
  const limit = 1 << roles.length;
  for (let mask = 1; mask < limit; mask += 1) {
    const subset = roles.filter((_, index) => (mask & (1 << index)) !== 0);
    const champions = neighborhood(subset, pools, available);
    const shortfall = subset.length - champions.length;
    if (shortfall <= 0) continue;
    if (!best || shortfall > best.shortfall || (shortfall === best.shortfall && subset.length < best.roles.length)) {
      const roleLabel = subset.length === 1
        ? subset[0][0].toUpperCase() + subset[0].slice(1)
        : `${subset.slice(0, -1).map((role) => role[0].toUpperCase() + role.slice(1)).join(", ")} and ${subset[subset.length - 1][0].toUpperCase() + subset[subset.length - 1].slice(1)}`;
      const names = champions.map(championName).join(", ");
      const championPhrase = champions.length === 0 ? "no remaining champion" : names;
      best = {
        roles: subset,
        championIds: champions,
        shortfall,
        explanation: subset.length === 1
          ? `${roleLabel} needs 1 distinct champion and has ${championPhrase}.`
          : `${roleLabel} need ${subset.length} distinct champions and share only ${champions.length}: ${championPhrase}.`,
      };
    }
  }
  return best;
}

export function liveChampions(input: {
  pools: RolePools;
  assignedChampionIds?: readonly string[];
  unavailableChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
}): string[] {
  const blocked = new Set([...(input.unavailableChampionIds ?? []), ...(input.bannedChampionIds ?? [])]);
  const assigned = unique(input.assignedChampionIds ?? []).filter((id) => !blocked.has(id));
  const pool = unique(COMPETITIVE_ROLES.flatMap((role) => [...(input.pools[role] ?? [])]))
    .filter((id) => !blocked.has(id) && !assigned.includes(id));
  return [...assigned, ...pool];
}

export function diagnoseRoleConflict(input: {
  pools: RolePools;
  assignedChampionIds?: readonly string[];
  unavailableChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
  lockedAssignments?: readonly LockedRoleAssignment[];
  label?: string;
}): {
  feasible: boolean;
  uncoveredRoles: CompetitiveRole[];
  witness: HallWitness | null;
  explanation: string;
} {
  const assigned = unique(input.assignedChampionIds ?? []);
  const live = liveChampions(input);
  const assignedMatch = assignRoles(assigned, input.pools, input.lockedAssignments);
  const feasible = canCompleteWithMandatory({
    pools: input.pools,
    assignedChampionIds: assigned,
    availableChampionIds: live,
    lockedAssignments: input.lockedAssignments,
  });
  const witness = feasible ? null : hallWitness(input.pools, live);
  const uncoveredRoles = witness?.roles
    ?? COMPETITIVE_ROLES.filter((role) => !assignedMatch.some((row) => row.role === role));
  const label = input.label ?? "This plan";
  if (feasible) {
    return {
      feasible: true,
      uncoveredRoles: [],
      witness: null,
      explanation: `${label} can still cover five roles.`,
    };
  }
  if (witness) {
    return {
      feasible: false,
      uncoveredRoles,
      witness,
      explanation: `${label} cannot cover five roles. ${witness.explanation}`,
    };
  }
  if (assigned.length > 0 && assignRoles(live, input.pools).length === 5) {
    return {
      feasible: false,
      uncoveredRoles,
      witness: null,
      explanation: `${label} has a five-role assignment among the remaining champions, but the current selections cannot be kept in any legal completion.`,
    };
  }
  return {
    feasible: false,
    uncoveredRoles,
    witness: null,
    explanation: `${label} cannot assign the current selections to distinct roles.`,
  };
}
