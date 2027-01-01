import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";
import { diagnoseRoleConflict } from "./conflict";

export type FeasibilityStatus =
  | "jointly-feasible"
  | "c9-only-feasible"
  | "infeasible"
  | "insufficient-information"
  | "search-incomplete";

export interface JointFeasibilityInput {
  c9Picks: readonly string[];
  opponentPicks: readonly string[];
  c9Pools: RolePools | null;
  opponentPools: RolePools | null;
  unavailableChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
  requireComplete?: boolean;
  label?: string;
}

export interface JointFeasibilityResult {
  status: FeasibilityStatus;
  feasible: boolean;
  roles: CompetitiveRole[];
  championIds: string[];
  explanation: string;
}

interface Slot {
  team: "c9" | "opponent";
  role: CompetitiveRole;
}

function unique(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function poolIds(pools: RolePools): string[] {
  return unique(COMPETITIVE_ROLES.flatMap((role) => [...(pools[role] ?? [])]));
}

function rolesFor(championId: string, pools: RolePools): CompetitiveRole[] {
  return COMPETITIVE_ROLES.filter((role) => (pools[role] ?? []).includes(championId));
}

function liveForRole(
  pools: RolePools,
  role: CompetitiveRole,
  blocked: ReadonlySet<string>,
  reservedByOther: ReadonlySet<string>,
): string[] {
  return unique(pools[role] ?? []).filter((id) => !blocked.has(id) && !reservedByOther.has(id)).sort((a, b) => a.localeCompare(b));
}

function matchSlots(
  slots: Slot[],
  championIds: string[],
  allowed: (championId: string, slot: Slot) => boolean,
): Map<number, string> | null {
  const owner = new Map<number, string>();

  function place(championId: string, seen: Set<number>): boolean {
    for (let index = 0; index < slots.length; index += 1) {
      if (!allowed(championId, slots[index]) || seen.has(index)) continue;
      seen.add(index);
      const occupant = owner.get(index);
      if (!occupant || place(occupant, seen)) {
        owner.set(index, championId);
        return true;
      }
    }
    return false;
  }

  for (const championId of championIds) place(championId, new Set());
  return slots.every((_, index) => owner.has(index)) ? owner : null;
}

function completeWithMandatory(
  c9Pools: RolePools,
  opponentPools: RolePools,
  c9Picks: readonly string[],
  opponentPicks: readonly string[],
  blocked: ReadonlySet<string>,
): boolean {
  const slots: Slot[] = [
    ...COMPETITIVE_ROLES.map((role) => ({ team: "c9" as const, role })),
    ...COMPETITIVE_ROLES.map((role) => ({ team: "opponent" as const, role })),
  ];
  const mandatory = [
    ...c9Picks.map((championId) => ({ championId, team: "c9" as const })),
    ...opponentPicks.map((championId) => ({ championId, team: "opponent" as const })),
  ];
  const reserved = new Set([...c9Picks, ...opponentPicks]);
  const optional = unique([...poolIds(c9Pools), ...poolIds(opponentPools)])
    .filter((id) => !blocked.has(id) && !reserved.has(id))
    .sort((a, b) => a.localeCompare(b));

  const allowed = (championId: string, slot: Slot, team: "c9" | "opponent" | null) => {
    if (team && team !== slot.team) return false;
    const pools = slot.team === "c9" ? c9Pools : opponentPools;
    return rolesFor(championId, pools).includes(slot.role);
  };

  const orderedMandatory = [...mandatory].sort((a, b) => {
    const aRoles = rolesFor(a.championId, a.team === "c9" ? c9Pools : opponentPools).length;
    const bRoles = rolesFor(b.championId, b.team === "c9" ? c9Pools : opponentPools).length;
    return aRoles - bRoles || a.championId.localeCompare(b.championId);
  });

  function assignMandatory(index: number, usedSlots: Set<number>, usedChampions: Set<string>): boolean {
    if (index >= orderedMandatory.length) {
      const openSlots = slots.filter((_, slotIndex) => !usedSlots.has(slotIndex));
      const unused = optional.filter((id) => !usedChampions.has(id));
      return matchSlots(openSlots, unused, (championId, slot) => allowed(championId, slot, null)) !== null;
    }
    const current = orderedMandatory[index];
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
      if (usedSlots.has(slotIndex)) continue;
      if (!allowed(current.championId, slots[slotIndex], current.team)) continue;
      usedSlots.add(slotIndex);
      usedChampions.add(current.championId);
      if (assignMandatory(index + 1, usedSlots, usedChampions)) return true;
      usedSlots.delete(slotIndex);
      usedChampions.delete(current.championId);
    }
    return false;
  }

  return assignMandatory(0, new Set(), new Set());
}

function sharedRoleWitness(
  c9Pools: RolePools,
  opponentPools: RolePools,
  blocked: ReadonlySet<string>,
  c9Picks: readonly string[],
  opponentPicks: readonly string[],
): { roles: CompetitiveRole[]; championIds: string[]; explanation: string } | null {
  const c9Taken = new Set(c9Picks);
  const opponentTaken = new Set(opponentPicks);
  for (const role of COMPETITIVE_ROLES) {
    const c9Live = liveForRole(c9Pools, role, blocked, opponentTaken);
    const opponentLive = liveForRole(opponentPools, role, blocked, c9Taken);
    if (c9Live.length === 1 && opponentLive.length === 1 && c9Live[0] === opponentLive[0]) {
      const championId = c9Live[0];
      return {
        roles: [role],
        championIds: [championId],
        explanation: `Both teams require ${championName(championId)} for ${role}. No alternative ${role} remains in either configured pool.`,
      };
    }
  }
  return null;
}

/**
 * Authoritative completion check for one game.
 * Advisory planning, current-game lock legality, and projected future feasibility
 * all call this contract. Unknown opponent pools stay C9-only; they are not
 * treated as proof that the opponent cannot finish.
 */
export function evaluateJointFeasibility(input: JointFeasibilityInput): JointFeasibilityResult {
  if (!memo) return solveJointFeasibility(input);
  const key = JSON.stringify(input);
  let result = memo.get(key);
  if (!result) memo.set(key, (result = solveJointFeasibility(input)));
  return result;
}

let memo: Map<string, JointFeasibilityResult> | null = null;

/**
 * Reuse answers for identical questions while `run` is on the stack. A search
 * asks the same ones thousands of times; nothing is kept afterwards.
 */
export function withFeasibilityMemo<T>(run: () => T): T {
  if (memo) return run();
  memo = new Map();
  try {
    return run();
  } finally {
    memo = null;
  }
}

function solveJointFeasibility(input: JointFeasibilityInput): JointFeasibilityResult {
  const label = input.label ?? "This game";
  const c9Picks = unique(input.c9Picks);
  const opponentPicks = unique(input.opponentPicks);
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const banned = new Set(input.bannedChampionIds ?? []);
  const blocked = new Set([...unavailable, ...banned]);

  const shared = c9Picks.filter((id) => opponentPicks.includes(id));
  if (shared.length > 0) {
    return {
      status: "infeasible",
      feasible: false,
      roles: [],
      championIds: shared,
      explanation: `${label}: ${shared.map(championName).join(", ")} cannot be assigned to both teams.`,
    };
  }

  const blockedPicks = [...c9Picks, ...opponentPicks].filter((id) => blocked.has(id));
  if (blockedPicks.length > 0) {
    return {
      status: "infeasible",
      feasible: false,
      roles: [],
      championIds: blockedPicks,
      explanation: `${label} still lists ${blockedPicks.map(championName).join(", ")}, which is banned or already spent.`,
    };
  }

  if (!input.c9Pools) {
    return {
      status: "insufficient-information",
      feasible: false,
      roles: [...COMPETITIVE_ROLES],
      championIds: [],
      explanation: `${label}: C9 role pools are unavailable, so role feasibility is unknown.`,
    };
  }

  const c9Diagnosis = diagnoseRoleConflict({
    pools: input.c9Pools,
    assignedChampionIds: c9Picks,
    unavailableChampionIds: [...unavailable, ...opponentPicks],
    bannedChampionIds: [...banned],
    label: `${label} C9`,
  });

  if (!input.opponentPools) {
    if (!c9Diagnosis.feasible) {
      return {
        status: "infeasible",
        feasible: false,
        roles: c9Diagnosis.uncoveredRoles,
        championIds: c9Diagnosis.witness?.championIds ?? [],
        explanation: c9Diagnosis.explanation,
      };
    }
    return {
      status: "c9-only-feasible",
      feasible: true,
      roles: [],
      championIds: [],
      explanation: `${label}: C9 can cover five roles. Opponent pools are unavailable, so the joint assignment is unknown.`,
    };
  }

  if (!c9Diagnosis.feasible) {
    return {
      status: "infeasible",
      feasible: false,
      roles: c9Diagnosis.uncoveredRoles,
      championIds: c9Diagnosis.witness?.championIds ?? [],
      explanation: c9Diagnosis.explanation,
    };
  }

  const opponentDiagnosis = diagnoseRoleConflict({
    pools: input.opponentPools,
    assignedChampionIds: opponentPicks,
    unavailableChampionIds: [...unavailable, ...c9Picks],
    bannedChampionIds: [...banned],
    label: `${label} opponent`,
  });
  if (!opponentDiagnosis.feasible) {
    return {
      status: "infeasible",
      feasible: false,
      roles: opponentDiagnosis.uncoveredRoles,
      championIds: opponentDiagnosis.witness?.championIds ?? [],
      explanation: opponentDiagnosis.explanation,
    };
  }

  if (input.requireComplete && (c9Picks.length !== 5 || opponentPicks.length !== 5)) {
    return {
      status: "infeasible",
      feasible: false,
      roles: [...COMPETITIVE_ROLES],
      championIds: [...c9Picks, ...opponentPicks],
      explanation: `${label} is locked or marked complete, but both teams do not have five picks.`,
    };
  }

  if (completeWithMandatory(input.c9Pools, input.opponentPools, c9Picks, opponentPicks, blocked)) {
    return {
      status: "jointly-feasible",
      feasible: true,
      roles: [],
      championIds: [],
      explanation: input.requireComplete
        ? `${label}: both completed compositions cover five roles with distinct champions.`
        : `${label}: a joint ten-role completion exists under the configured pools.`,
    };
  }

  const sharedWitness = sharedRoleWitness(input.c9Pools, input.opponentPools, blocked, c9Picks, opponentPicks);
  if (sharedWitness) {
    return {
      status: "infeasible",
      feasible: false,
      roles: sharedWitness.roles,
      championIds: sharedWitness.championIds,
      explanation: `${label}: ${sharedWitness.explanation}`,
    };
  }

  return {
    status: "infeasible",
    feasible: false,
    roles: [...COMPETITIVE_ROLES],
    championIds: [],
    explanation: `${label}: each team can still cover its own roles, but no joint assignment gives both teams five distinct champions.`,
  };
}
