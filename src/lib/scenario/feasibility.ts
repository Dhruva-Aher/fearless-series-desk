import type { CompetitiveRole } from "@/lib/types";

export const COMPETITIVE_ROLES: readonly CompetitiveRole[] = [
  "top",
  "jungle",
  "mid",
  "bot",
  "support",
];

export type RolePools = Record<CompetitiveRole, readonly string[]>;

/** Incomplete observed pools are missing evidence, not proof that a role cannot be filled. */
export function rolePoolsCoverAllRoles(pools: RolePools | null | undefined): pools is RolePools {
  return Boolean(pools && COMPETITIVE_ROLES.every((role) => (pools[role] ?? []).length > 0));
}

export interface RoleFeasibilityInput {
  rolePools: RolePools;
  /** Number of future games to cover, with one distinct champion per role per game. */
  gamesRemaining: number;
  unavailableChampionIds?: readonly string[];
}

export interface RoleAssignment {
  role: CompetitiveRole;
  gameOffset: number;
  championId: string;
}

export interface RoleCoverage {
  required: number;
  covered: number;
  shortage: number;
  liveOptions: string[];
}

export interface RoleFeasibilityResult {
  gamesRemaining: number;
  totalSlots: number;
  maxCoveredSlots: number;
  feasible: boolean;
  assignments: RoleAssignment[];
  perRole: Record<CompetitiveRole, RoleCoverage>;
  liveOptionsByRole: Record<CompetitiveRole, string[]>;
  criticalChampionIds: string[];
}

interface MatchResult {
  assignments: RoleAssignment[];
  maxCoveredSlots: number;
  perRoleCovered: Record<CompetitiveRole, number>;
}

function normalizedPools(
  rolePools: RolePools,
  unavailableChampionIds: ReadonlySet<string>,
): Record<CompetitiveRole, string[]> {
  return Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [
      role,
      Array.from(
        new Set(rolePools[role] ?? []),
      )
        .filter((championId) => championId && !unavailableChampionIds.has(championId))
        .sort((a, b) => a.localeCompare(b)),
    ]),
  ) as Record<CompetitiveRole, string[]>;
}

function matchRoleSlots(
  rolePools: Record<CompetitiveRole, string[]>,
  gamesRemaining: number,
): MatchResult {
  const slots = COMPETITIVE_ROLES.flatMap((role) =>
    Array.from({ length: gamesRemaining }, (_, index) => ({
      role,
      gameOffset: index + 1,
    })),
  );
  const championOwner = new Map<string, number>();
  const championBySlot = new Map<number, string>();

  function augment(slotIndex: number, visitedChampions: Set<string>): boolean {
    const role = slots[slotIndex]?.role;
    if (!role) return false;

    for (const championId of rolePools[role]) {
      if (visitedChampions.has(championId)) continue;
      visitedChampions.add(championId);

      const previousSlot = championOwner.get(championId);
      if (previousSlot === undefined || augment(previousSlot, visitedChampions)) {
        championOwner.set(championId, slotIndex);
        championBySlot.set(slotIndex, championId);
        return true;
      }
    }
    return false;
  }

  for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
    augment(slotIndex, new Set());
  }

  const assignments: RoleAssignment[] = Array.from(championBySlot)
    .map(([slotIndex, championId]) => ({
      ...slots[slotIndex],
      championId,
    }))
    .sort(
      (a, b) =>
        a.gameOffset - b.gameOffset ||
        COMPETITIVE_ROLES.indexOf(a.role) - COMPETITIVE_ROLES.indexOf(b.role),
    );
  const perRoleCovered = Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [
      role,
      assignments.filter((assignment) => assignment.role === role).length,
    ]),
  ) as Record<CompetitiveRole, number>;

  return { assignments, maxCoveredSlots: assignments.length, perRoleCovered };
}

/**
 * Maximum bipartite matching between role/game slots and unique champions.
 * A champion compatible with multiple roles remains a single-use resource.
 */
export function analyzeRoleFeasibility(
  input: RoleFeasibilityInput,
): RoleFeasibilityResult {
  const { gamesRemaining } = input;
  if (!Number.isInteger(gamesRemaining) || gamesRemaining < 0) {
    throw new RangeError("gamesRemaining must be a non-negative integer");
  }

  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const liveOptionsByRole = normalizedPools(input.rolePools, unavailable);
  const matching = matchRoleSlots(liveOptionsByRole, gamesRemaining);
  const perRole = Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => {
      const required = gamesRemaining;
      const covered = matching.perRoleCovered[role];
      return [
        role,
        {
          required,
          covered,
          shortage: required - covered,
          liveOptions: liveOptionsByRole[role],
        },
      ];
    }),
  ) as Record<CompetitiveRole, RoleCoverage>;
  const allChampions = Array.from(
    new Set(COMPETITIVE_ROLES.flatMap((role) => liveOptionsByRole[role])),
  ).sort((a, b) => a.localeCompare(b));
  const criticalChampionIds = allChampions.filter((championId) => {
    const withoutChampion = new Set(unavailable);
    withoutChampion.add(championId);
    const reducedPools = normalizedPools(input.rolePools, withoutChampion);
    return matchRoleSlots(reducedPools, gamesRemaining).maxCoveredSlots < matching.maxCoveredSlots;
  });
  const totalSlots = COMPETITIVE_ROLES.length * gamesRemaining;

  return {
    gamesRemaining,
    totalSlots,
    maxCoveredSlots: matching.maxCoveredSlots,
    feasible: matching.maxCoveredSlots === totalSlots,
    assignments: matching.assignments,
    perRole,
    liveOptionsByRole,
    criticalChampionIds,
  };
}