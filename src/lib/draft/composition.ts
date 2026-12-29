import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";

export type CompositionStatus =
  | "illegal"
  | "role-infeasible"
  | "role-uncertain"
  | "feasible"
  | "partial";

export interface RoleAssignment {
  role: CompetitiveRole;
  championId: string;
}

export interface CompositionAssessment {
  status: CompositionStatus;
  legal: boolean;
  feasible: boolean;
  assignments: RoleAssignment[];
  uncoveredRoles: CompetitiveRole[];
  contestedChampionIds: string[];
  unknownChampionIds: string[];
  explanations: string[];
  replacements: Array<{ championId: string; restoresRoles: CompetitiveRole[] }>;
}

function poolsFor(championId: string, pools: RolePools | null): CompetitiveRole[] {
  if (!pools) return [];
  return COMPETITIVE_ROLES.filter((role) => (pools[role] ?? []).includes(championId));
}

export interface LockedRoleAssignment {
  championId: string;
  role: CompetitiveRole;
}

/** Maximum matching of distinct champions onto distinct roles. Locked assignments stay fixed. */
export function assignRoles(
  championIds: readonly string[],
  pools: RolePools,
  lockedAssignments: readonly LockedRoleAssignment[] = [],
): RoleAssignment[] {
  const champions = Array.from(new Set(championIds.filter(Boolean)));
  const roleOwner = new Map<CompetitiveRole, string>();
  const lockedChampion = new Map<string, CompetitiveRole>();
  for (const lock of lockedAssignments) {
    if (!champions.includes(lock.championId)) return [];
    if (lockedChampion.has(lock.championId) || roleOwner.has(lock.role)) return [];
    if (!poolsFor(lock.championId, pools).includes(lock.role)) return [];
    lockedChampion.set(lock.championId, lock.role);
    roleOwner.set(lock.role, lock.championId);
  }

  function place(championId: string, seen: Set<CompetitiveRole>): boolean {
    if (lockedChampion.has(championId)) return roleOwner.get(lockedChampion.get(championId)!) === championId;
    for (const role of poolsFor(championId, pools)) {
      if (seen.has(role)) continue;
      if ([...lockedChampion.values()].includes(role)) continue;
      seen.add(role);
      const occupant = roleOwner.get(role);
      if (occupant && lockedChampion.has(occupant)) continue;
      if (!occupant || place(occupant, seen)) {
        roleOwner.set(role, championId);
        return true;
      }
    }
    return false;
  }

  for (const championId of champions) {
    if (lockedChampion.has(championId)) continue;
    place(championId, new Set());
  }
  const lockedPlaced = [...lockedChampion.entries()].every(([championId, role]) => roleOwner.get(role) === championId);
  if (!lockedPlaced) return [];
  return COMPETITIVE_ROLES.flatMap((role) => {
    const championId = roleOwner.get(role);
    return championId ? [{ role, championId }] : [];
  });
}

export function assessComposition(input: {
  championIds: readonly string[];
  pools: RolePools | null;
  unavailableChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
  label?: string;
}): CompositionAssessment {
  const label = input.label ?? "This composition";
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const banned = new Set(input.bannedChampionIds ?? []);
  const champions = input.championIds.filter(Boolean);
  const explanations: string[] = [];
  const illegal = champions.some((id) => unavailable.has(id) || banned.has(id))
    || new Set(champions).size !== champions.length;

  if (illegal) {
    return {
      status: "illegal",
      legal: false,
      feasible: false,
      assignments: [],
      uncoveredRoles: [...COMPETITIVE_ROLES],
      contestedChampionIds: [],
      unknownChampionIds: [],
      explanations: [`${label} breaks Fearless or uniqueness rules before role coverage is considered.`],
      replacements: [],
    };
  }

  if (!input.pools) {
    return {
      status: champions.length === 5 ? "role-uncertain" : "partial",
      legal: true,
      feasible: false,
      assignments: [],
      uncoveredRoles: [],
      contestedChampionIds: [],
      unknownChampionIds: [],
      explanations: [`${label} is legal under Fearless rules, but role pools are unavailable, so role feasibility is unknown.`],
      replacements: [],
    };
  }

  const unknownChampionIds = champions.filter((id) => poolsFor(id, input.pools).length === 0);
  const assignments = assignRoles(champions.filter((id) => !unknownChampionIds.includes(id)), input.pools);
  const covered = new Set(assignments.map((row) => row.role));
  const uncoveredRoles = COMPETITIVE_ROLES.filter((role) => !covered.has(role));
  const assigned = new Set(assignments.map((row) => row.championId));
  const contestedChampionIds = champions.filter((id) => !assigned.has(id) && !unknownChampionIds.includes(id));

  if (unknownChampionIds.length > 0 && champions.length === 5 && uncoveredRoles.length === 0) {
    explanations.push(`${label} can cover every role only if untagged champions are allowed to fill the unmatched roles.`);
  }

  if (champions.length < 5) {
    const completion = completePartial(champions, input.pools, unavailable, banned);
    explanations.push(
      completion.possible
        ? `${label} is partial. A role-feasible completion is still possible.`
        : `${label} is partial, and no remaining pool champion can finish the missing roles.`,
    );
    return {
      status: "partial",
      legal: true,
      feasible: completion.possible,
      assignments,
      uncoveredRoles: completion.missingRoles,
      contestedChampionIds,
      unknownChampionIds,
      explanations,
      replacements: completion.replacements,
    };
  }

  if (unknownChampionIds.length > 0) {
    explanations.push(
      `${label} includes ${unknownChampionIds.map(championName).join(", ")}, which ${unknownChampionIds.length === 1 ? "is" : "are"} outside the configured role pool.`,
    );
    return {
      status: "role-uncertain",
      legal: true,
      feasible: false,
      assignments,
      uncoveredRoles,
      contestedChampionIds,
      unknownChampionIds,
      explanations,
      replacements: replacementOptions(champions, input.pools, unavailable, banned, uncoveredRoles),
    };
  }

  if (uncoveredRoles.length > 0) {
    explanations.push(
      `${label} cannot cover ${uncoveredRoles.join(", ")}. ${contestedChampionIds.length > 0 ? `Contending champions: ${contestedChampionIds.map(championName).join(", ")}.` : "No unused champion in the pool covers the missing role."}`,
    );
    return {
      status: "role-infeasible",
      legal: true,
      feasible: false,
      assignments,
      uncoveredRoles,
      contestedChampionIds,
      unknownChampionIds,
      explanations,
      replacements: replacementOptions(champions, input.pools, unavailable, banned, uncoveredRoles),
    };
  }

  explanations.push(`${label} assigns five distinct champions to five distinct roles under the configured pools.`);
  return {
    status: "feasible",
    legal: true,
    feasible: true,
    assignments,
    uncoveredRoles: [],
    contestedChampionIds: [],
    unknownChampionIds: [],
    explanations,
    replacements: [],
  };
}

function completePartial(
  champions: readonly string[],
  pools: RolePools,
  unavailable: ReadonlySet<string>,
  banned: ReadonlySet<string>,
): { possible: boolean; missingRoles: CompetitiveRole[]; replacements: CompositionAssessment["replacements"] } {
  const used = new Set(champions);
  const candidates = Array.from(new Set(COMPETITIVE_ROLES.flatMap((role) => [...(pools[role] ?? [])])))
    .filter((id) => !used.has(id) && !unavailable.has(id) && !banned.has(id));
  const needed = 5 - champions.length;
  const replacements: CompositionAssessment["replacements"] = [];
  for (const championId of candidates) {
    const next = assignRoles([...champions, championId], pools);
    if (next.length > assignRoles(champions, pools).length) {
      replacements.push({ championId, restoresRoles: next.map((row) => row.role) });
    }
  }
  // A completion exists when some set of remaining champions fills five roles.
  // The pool is small, so search combinations up to the missing slot count.
  const possible = canComplete(champions, candidates, pools, needed);
  const missingRoles = COMPETITIVE_ROLES.filter((role) => !assignRoles(champions, pools).some((row) => row.role === role));
  return { possible, missingRoles, replacements: replacements.slice(0, 8) };
}

function canComplete(
  champions: readonly string[],
  candidates: readonly string[],
  pools: RolePools,
  needed: number,
): boolean {
  if (needed <= 0) return assignRoles(champions, pools).length === 5;
  if (champions.length + candidates.length < 5) return false;
  // Even the full remaining pool cannot finish five roles, so no subset can.
  if (assignRoles([...champions, ...candidates], pools).length < 5) return false;

  function search(start: number, chosen: string[]): boolean {
    const covered = assignRoles([...champions, ...chosen], pools).length;
    if (chosen.length === needed) return covered === 5;
    // Each added champion can cover at most one additional role.
    if (covered + (needed - chosen.length) < 5) return false;
    for (let index = start; index < candidates.length; index += 1) {
      chosen.push(candidates[index]);
      if (search(index + 1, chosen)) return true;
      chosen.pop();
    }
    return false;
  }
  return search(0, []);
}

function replacementOptions(
  champions: readonly string[],
  pools: RolePools,
  unavailable: ReadonlySet<string>,
  banned: ReadonlySet<string>,
  uncoveredRoles: readonly CompetitiveRole[],
): CompositionAssessment["replacements"] {
  const used = new Set(champions);
  const candidates = Array.from(new Set(uncoveredRoles.flatMap((role) => [...(pools[role] ?? [])])))
    .filter((id) => !used.has(id) && !unavailable.has(id) && !banned.has(id));
  return candidates.flatMap((championId) => {
    for (const outgoing of champions) {
      const next = champions.map((id) => (id === outgoing ? championId : id));
      if (assignRoles(next, pools).length === 5) {
        return [{ championId, restoresRoles: [...uncoveredRoles] }];
      }
    }
    return [];
  }).slice(0, 6);
}

export function remainingRoleOptions(input: {
  pools: RolePools;
  unavailableChampionIds: readonly string[];
  reservedChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
}): Record<CompetitiveRole, string[]> {
  const blocked = new Set([
    ...input.unavailableChampionIds,
    ...(input.reservedChampionIds ?? []),
    ...(input.bannedChampionIds ?? []),
  ]);
  return Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [
      role,
      Array.from(new Set(input.pools[role] ?? [])).filter((id) => id && !blocked.has(id)).sort((a, b) => a.localeCompare(b)),
    ]),
  ) as Record<CompetitiveRole, string[]>;
}
