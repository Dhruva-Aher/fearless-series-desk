import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";
import { assignRoles, type LockedRoleAssignment } from "./composition";

export type CompletionTeam = "c9" | "opponent";

export interface JointCompletionInput {
  c9Picks: readonly string[];
  opponentPicks: readonly string[];
  c9Pools: RolePools;
  opponentPools: RolePools | null;
  unavailableChampionIds?: readonly string[];
  bannedChampionIds?: readonly string[];
  c9LockedAssignments?: readonly LockedRoleAssignment[];
  opponentLockedAssignments?: readonly LockedRoleAssignment[];
}

export interface CompletionConflict {
  team: CompletionTeam | "both";
  roles: CompetitiveRole[];
  championIds: string[];
  explanation: string;
  alternatives: string[];
}

export type JointCompletionResult =
  | {
      status: "unchanged" | "completed";
      c9Picks: string[];
      opponentPicks: string[];
      addedC9: string[];
      addedOpponent: string[];
      c9Assignments: Array<{ role: CompetitiveRole; championId: string }>;
      opponentAssignments: Array<{ role: CompetitiveRole; championId: string }>;
      explanation: string;
    }
  | {
      status: "conflict";
      c9Picks: string[];
      opponentPicks: string[];
      conflicts: CompletionConflict[];
      explanation: string;
    };

function unique(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function poolIds(pools: RolePools): string[] {
  return unique(COMPETITIVE_ROLES.flatMap((role) => [...(pools[role] ?? [])]));
}

function rolesFor(championId: string, pools: RolePools): CompetitiveRole[] {
  return COMPETITIVE_ROLES.filter((role) => (pools[role] ?? []).includes(championId));
}

function poolOrder(pools: RolePools): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const role of COMPETITIVE_ROLES) {
    for (const championId of pools[role] ?? []) {
      if (!championId || seen.has(championId)) continue;
      seen.add(championId);
      ordered.push(championId);
    }
  }
  return ordered;
}

function teamLabel(team: CompletionTeam): string {
  return team === "c9" ? "C9" : "the opponent";
}

function existingIssues(
  team: CompletionTeam,
  picks: readonly string[],
  pools: RolePools | null,
  unavailable: ReadonlySet<string>,
  banned: ReadonlySet<string>,
  otherPicks: readonly string[],
  locks: readonly LockedRoleAssignment[] = [],
): CompletionConflict[] {
  const conflicts: CompletionConflict[] = [];
  const label = teamLabel(team);
  if (picks.length > 5) {
    conflicts.push({
      team,
      roles: [...COMPETITIVE_ROLES],
      championIds: [...picks],
      explanation: `${label} already has more than five selections.`,
      alternatives: ["Remove the extra selection before completing the remaining roles."],
    });
  }
  if (unique(picks).length !== picks.filter(Boolean).length) {
    conflicts.push({
      team,
      roles: [],
      championIds: [...picks],
      explanation: `${label} lists the same champion more than once.`,
      alternatives: ["Remove the duplicate selection."],
    });
  }
  for (const championId of unique(picks)) {
    if (unavailable.has(championId)) {
      conflicts.push({
        team,
        roles: pools ? rolesFor(championId, pools) : [],
        championIds: [championId],
        explanation: `${championName(championId)} is already spent and cannot stay in this game's ${label} composition.`,
        alternatives: [`Remove ${championName(championId)} from the current selections.`],
      });
    }
    if (banned.has(championId)) {
      conflicts.push({
        team,
        roles: pools ? rolesFor(championId, pools) : [],
        championIds: [championId],
        explanation: `${championName(championId)} is a priority ban and cannot also be picked.`,
        alternatives: [`Remove ${championName(championId)} from the picks or from the priority bans.`],
      });
    }
    if (otherPicks.includes(championId)) {
      conflicts.push({
        team: "both",
        roles: [],
        championIds: [championId],
        explanation: `${championName(championId)} is selected by both teams.`,
        alternatives: [`Keep ${championName(championId)} on only one team.`],
      });
    }
    if (pools && rolesFor(championId, pools).length === 0) {
      conflicts.push({
        team,
        roles: [],
        championIds: [championId],
        explanation: `${championName(championId)} is an off-meta selection for ${label}. Automatic completion will not replace it or invent a role.`,
        alternatives: [`Remove ${championName(championId)}, or assign roles manually with the off-meta override.`],
      });
    }
  }
  if (pools && picks.length > 0 && picks.every((id) => rolesFor(id, pools).length > 0)) {
    const assigned = assignRoles(picks, pools, locks);
    if (assigned.length < unique(picks).length) {
      conflicts.push({
        team,
        roles: COMPETITIVE_ROLES.filter((role) => !assigned.some((row) => row.role === role)),
        championIds: unique(picks),
        explanation: `${label}'s current selections cannot be assigned to distinct roles under the configured pools.`,
        alternatives: ["Change one of the current selections. Automatic completion will not replace them."],
      });
    }
  }
  return conflicts;
}

interface SearchTeam {
  team: CompletionTeam;
  picks: string[];
  pools: RolePools;
  locks: readonly LockedRoleAssignment[];
}

/**
 * Fill remaining champion slots, then require a perfect role matching.
 * Existing champions stay mandatory. Their unlocked roles are reassigned by
 * maximum matching after every addition, so a flex champion is not frozen into
 * the first role that accepted it.
 */
function searchJoint(teams: SearchTeam[], blocked: Set<string>): { c9: string[]; opponent: string[] } | null {
  const chosen = {
    c9: [...(teams.find((team) => team.team === "c9")?.picks ?? [])],
    opponent: [...(teams.find((team) => team.team === "opponent")?.picks ?? [])],
  };

  function matched(team: SearchTeam): boolean {
    return assignRoles(chosen[team.team], team.pools, team.locks).length === chosen[team.team].length;
  }

  function walk(teamIndex: number): boolean {
    if (teamIndex >= teams.length) {
      return teams.every((team) => chosen[team.team].length === 5 && assignRoles(chosen[team.team], team.pools, team.locks).length === 5);
    }
    const team = teams[teamIndex];
    if (chosen[team.team].length === 5) {
      return assignRoles(chosen[team.team], team.pools, team.locks).length === 5 && walk(teamIndex + 1);
    }
    for (const championId of poolOrder(team.pools)) {
      if (blocked.has(championId) || chosen[team.team].includes(championId)) continue;
      blocked.add(championId);
      chosen[team.team].push(championId);
      if (matched(team) && walk(teamIndex)) {
        return true;
      }
      chosen[team.team].pop();
      blocked.delete(championId);
    }
    return false;
  }

  if (!walk(0)) return null;
  return { c9: chosen.c9, opponent: chosen.opponent };
}

function failureFrom(
  input: JointCompletionInput,
  conflicts: CompletionConflict[],
): JointCompletionResult {
  return {
    status: "conflict",
    c9Picks: [...input.c9Picks],
    opponentPicks: [...input.opponentPicks],
    conflicts,
    explanation: conflicts[0]?.explanation ?? "No legal completion exists for the current selections.",
  };
}

/** Complete both teams together. Existing selections stay mandatory. */
export function completeJointComposition(input: JointCompletionInput): JointCompletionResult {
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const banned = new Set(input.bannedChampionIds ?? []);
  const c9Locks = input.c9LockedAssignments ?? [];
  const opponentLocks = input.opponentLockedAssignments ?? [];
  const c9Picks = unique([...input.c9Picks.filter(Boolean), ...c9Locks.map((lock) => lock.championId)]);
  const opponentPicks = unique([...input.opponentPicks.filter(Boolean), ...opponentLocks.map((lock) => lock.championId)]);
  const conflicts = [
    ...existingIssues("c9", c9Picks, input.c9Pools, unavailable, banned, opponentPicks, c9Locks),
    ...existingIssues("opponent", opponentPicks, input.opponentPools, unavailable, banned, c9Picks, opponentLocks),
  ];
  if (conflicts.length > 0) return failureFrom(input, conflicts);

  const c9Ready = c9Picks.length === 5 && assignRoles(c9Picks, input.c9Pools, c9Locks).length === 5;
  const opponentReady = input.opponentPools
    ? opponentPicks.length === 5 && assignRoles(opponentPicks, input.opponentPools, opponentLocks).length === 5
    : opponentPicks.length === 5;
  if (c9Ready && opponentReady) {
    return {
      status: "unchanged",
      c9Picks: [...c9Picks],
      opponentPicks: [...opponentPicks],
      addedC9: [],
      addedOpponent: [],
      c9Assignments: assignRoles(c9Picks, input.c9Pools, c9Locks),
      opponentAssignments: input.opponentPools ? assignRoles(opponentPicks, input.opponentPools, opponentLocks) : [],
      explanation: "Both compositions already cover their required roles. Nothing was changed.",
    };
  }

  if (!input.opponentPools && opponentPicks.length < 5) {
    return failureFrom(input, [{
      team: "opponent",
      roles: [...COMPETITIVE_ROLES],
      championIds: [...opponentPicks],
      explanation: "Opponent role pools are unavailable, so the opponent composition cannot be completed automatically.",
      alternatives: ["Enter the remaining opponent picks manually."],
    }]);
  }

  const blocked = new Set<string>([...unavailable, ...banned, ...c9Picks, ...opponentPicks]);
  const teams: SearchTeam[] = [{ team: "c9", picks: c9Picks, pools: input.c9Pools, locks: c9Locks }];
  if (input.opponentPools) teams.push({ team: "opponent", picks: opponentPicks, pools: input.opponentPools, locks: opponentLocks });

  const solved = searchJoint(teams, blocked);
  if (!solved) {
    const missing: CompletionConflict[] = [];
    for (const team of teams) {
      if (team.picks.length === 5 && assignRoles(team.picks, team.pools).length === 5) continue;
      const live = poolIds(team.pools).filter((id) => !unavailable.has(id) && !banned.has(id) && !c9Picks.includes(id) && !opponentPicks.includes(id));
      const assigned = assignRoles(team.picks, team.pools, team.locks);
      const openRoles = COMPETITIVE_ROLES.filter((role) => !assigned.some((row) => row.role === role));
      missing.push({
        team: team.team,
        roles: openRoles,
        championIds: team.picks,
        explanation: `${teamLabel(team.team)} cannot finish ${openRoles.join(", ") || "the remaining roles"} without changing an existing selection. ${live.length} unused pool champion${live.length === 1 ? "" : "s"} remain after spent champions, bans, and the other team's picks.`,
        alternatives: openRoles.map((role) => `Free a legal ${role} champion or remove a conflicting selection.`),
      });
    }
    return failureFrom(input, missing.length > 0 ? missing : [{
      team: "both",
      roles: [...COMPETITIVE_ROLES],
      championIds: [...c9Picks, ...opponentPicks],
      explanation: "No joint completion covers both teams without changing an existing selection.",
      alternatives: ["Change one mandatory selection, then complete the remaining roles again."],
    }]);
  }

  const addedC9 = solved.c9.filter((id) => !c9Picks.includes(id));
  const addedOpponent = solved.opponent.filter((id) => !opponentPicks.includes(id));
  return {
    status: addedC9.length === 0 && addedOpponent.length === 0 ? "unchanged" : "completed",
    c9Picks: solved.c9,
    opponentPicks: solved.opponent,
    addedC9,
    addedOpponent,
    c9Assignments: assignRoles(solved.c9, input.c9Pools, c9Locks),
    opponentAssignments: input.opponentPools ? assignRoles(solved.opponent, input.opponentPools, opponentLocks) : [],
    explanation: addedC9.length === 0 && addedOpponent.length === 0
      ? "Both compositions already cover their required roles. Nothing was changed."
      : "Filled only the unoccupied roles. Existing selections were kept.",
  };
}
