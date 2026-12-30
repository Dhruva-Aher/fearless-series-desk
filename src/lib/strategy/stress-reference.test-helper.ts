/**
 * Test-only independent exhaustive reference verifier for stress testing.
 *
 * IMPORTANT: This module intentionally imports NO production implementation of:
 * - stress testing
 * - disruption application
 * - joint feasibility
 * - role matching
 * - composition completion
 * - conflict diagnosis
 * - repair validation
 * - candidate generation
 *
 * Only basic TypeScript types are shared.
 */
import type { RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
import type { Disruption, DisruptionOutcomeKind } from "./stress";

const ROLES: readonly CompetitiveRole[] = ["top", "jungle", "mid", "bot", "support"];

type Assignment = Record<CompetitiveRole, string>;

function dedupe(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function poolList(pools: RolePools): string[] {
  return dedupe(ROLES.flatMap((role) => [...(pools[role] ?? [])])).sort((a, b) => a.localeCompare(b));
}

function isLocked(state: SeriesState, gameIndex: number): boolean {
  return (state.lockedGames ?? []).includes(gameIndex as SeriesState["activeGameIndex"]);
}

function spentBeforeGame(state: SeriesState, gameIndex: number): string[] {
  const spent: string[] = [];
  for (const game of state.games) {
    if (game.gameIndex < gameIndex) {
      spent.push(...game.plannedPicks, ...game.opponentPicks);
    }
  }
  return spent;
}

function firstOpenGame(state: SeriesState): SeriesState["games"][number] | null {
  for (const game of state.games) {
    if (!isLocked(state, game.gameIndex)) return game;
  }
  return null;
}

function bannedIn(game: SeriesState["games"][number]): string[] {
  return dedupe([...game.priorityBans, ...(game.opponentBans ?? [])]);
}

function opponentCanStillBan(game: SeriesState["games"][number]): boolean {
  const recorded = game.opponentBans?.length ?? 0;
  return recorded > 0 ? recorded < 5 : game.priorityBans.length < 5;
}

function listsAreFull(game: SeriesState["games"][number]): boolean {
  return game.plannedPicks.length >= 5 && game.opponentPicks.length >= 5 && game.priorityBans.length >= 5;
}

function projectedGames(state: SeriesState): number[] {
  const open = firstOpenGame(state);
  if (!open || !listsAreFull(open)) return [];
  return state.games
    .filter((g) => g.gameIndex > open.gameIndex && !isLocked(state, g.gameIndex))
    .map((g) => g.gameIndex);
}

function gamesInScope(state: SeriesState): number[] {
  const open = firstOpenGame(state);
  const projected = new Set(projectedGames(state));
  return state.games
    .filter((g) => isLocked(state, g.gameIndex) || g.plannedPicks.length > 0 || g.gameIndex === open?.gameIndex || projected.has(g.gameIndex))
    .map((g) => g.gameIndex);
}

/**
 * Exhaustive recursive enumeration of all distinct 5-role assignments
 * matching `mandatory` champions and avoiding `blocked` champions.
 * Stops early once `limit` valid assignments are found (default: 1 for existence checks).
 */
export function bruteForceAssignments(
  pools: RolePools,
  mandatory: readonly string[],
  blocked: ReadonlySet<string>,
  limit = 1,
): Assignment[] {
  const req = dedupe(mandatory);
  if (req.length > 5) return [];
  for (const id of req) {
    if (blocked.has(id)) return [];
  }
  // Ensure every mandatory champion exists in at least one role pool.
  for (const id of req) {
    if (!ROLES.some((role) => (pools[role] ?? []).includes(id))) return [];
  }

  const optionsByRole: Record<CompetitiveRole, string[]> = {
    top: dedupe(pools.top ?? []).filter((id) => !blocked.has(id)),
    jungle: dedupe(pools.jungle ?? []).filter((id) => !blocked.has(id)),
    mid: dedupe(pools.mid ?? []).filter((id) => !blocked.has(id)),
    bot: dedupe(pools.bot ?? []).filter((id) => !blocked.has(id)),
    support: dedupe(pools.support ?? []).filter((id) => !blocked.has(id)),
  };

  // Early exit if any role has no candidates
  for (const role of ROLES) {
    if (optionsByRole[role].length === 0) return [];
  }

  const results: Assignment[] = [];
  const used = new Set<string>();
  const current = {} as Assignment;
  const mandatorySet = new Set(req);

  function recurse(roleIdx: number, remainingMandatory: number): void {
    if (results.length >= limit) return;
    const rolesLeft = ROLES.length - roleIdx;
    if (remainingMandatory > rolesLeft) return;
    if (roleIdx === ROLES.length) {
      if (remainingMandatory === 0) {
        results.push({ ...current });
      }
      return;
    }
    const role = ROLES[roleIdx];
    for (const champ of optionsByRole[role]) {
      if (used.has(champ)) continue;
      const takesMandatory = mandatorySet.has(champ);
      used.add(champ);
      current[role] = champ;
      recurse(roleIdx + 1, takesMandatory ? remainingMandatory - 1 : remainingMandatory);
      used.delete(champ);
      if (results.length >= limit) return;
    }
  }

  recurse(0, req.length);
  return results;
}

/**
 * Independently check whether a compatible pair of 5-role assignments exists
 * (one for C9, one for opponent) using disjoint champion sets.
 */
export function bruteForceJointExists(
  c9Pools: RolePools,
  opponentPools: RolePools,
  c9Mandatory: readonly string[],
  opponentMandatory: readonly string[],
  blocked: ReadonlySet<string>,
): boolean {
  const c9Req = dedupe(c9Mandatory);
  const oppReq = dedupe(opponentMandatory);
  if (c9Req.some((id) => oppReq.includes(id))) return false;
  if (c9Req.some((id) => blocked.has(id)) || oppReq.some((id) => blocked.has(id))) return false;

  const oppBlockedForC9 = new Set([...blocked, ...oppReq]);
  const c9Assignments = bruteForceAssignments(c9Pools, c9Req, oppBlockedForC9, 25_000);
  for (const c9Assign of c9Assignments) {
    const oppBlocked = new Set([...blocked, ...Object.values(c9Assign)]);
    if (bruteForceAssignments(opponentPools, oppReq, oppBlocked, 1).length > 0) {
      return true;
    }
  }
  return false;
}

function applyOne(state: SeriesState, disruption: Disruption): SeriesState | null {
  const game = state.games.find((g) => g.gameIndex === disruption.gameIndex);
  if (!game || isLocked(state, game.gameIndex)) return null;
  const spent = new Set(spentBeforeGame(state, game.gameIndex));
  if (spent.has(disruption.championId)) return null;
  if (disruption.kind === "ban") {
    if (bannedIn(game).includes(disruption.championId) || !opponentCanStillBan(game)) return null;
    if (game.opponentPicks.includes(disruption.championId)) return null;
    return {
      ...state,
      games: state.games.map((g) =>
        g.gameIndex !== game.gameIndex ? g : g.opponentBans?.length
          ? { ...g, opponentBans: [...g.opponentBans, disruption.championId] }
          : { ...g, priorityBans: [...g.priorityBans, disruption.championId] },
      ),
    };
  }
  if (game.opponentPicks.includes(disruption.championId) || game.opponentPicks.length >= 5) return null;
  if (bannedIn(game).includes(disruption.championId)) return null;
  return {
    ...state,
    games: state.games.map((g) =>
      g.gameIndex === game.gameIndex ? { ...g, opponentPicks: [...g.opponentPicks, disruption.championId] } : g,
    ),
  };
}

function applySequence(state: SeriesState, disruptions: readonly Disruption[]): SeriesState | null {
  let current: SeriesState | null = state;
  for (const d of disruptions) {
    if (!current) return null;
    current = applyOne(current, d);
  }
  return current;
}

function seriesIsStructurallyLegal(state: SeriesState): boolean {
  const spent = new Set<string>();
  for (const game of state.games) {
    const seen = new Set<string>();
    for (const id of [...game.plannedPicks, ...game.opponentPicks]) {
      if (spent.has(id) || seen.has(id)) return false;
      seen.add(id);
    }
    for (const ban of bannedIn(game)) {
      if (game.plannedPicks.includes(ban) || game.opponentPicks.includes(ban)) return false;
    }
    for (const id of [...game.plannedPicks, ...game.opponentPicks]) spent.add(id);
  }
  return true;
}

export function referencePlanFeasible(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
): boolean {
  if (!seriesIsStructurallyLegal(state)) return false;
  for (const gameIndex of gamesInScope(state)) {
    const game = state.games.find((g) => g.gameIndex === gameIndex)!;
    const spent = spentBeforeGame(state, gameIndex);
    const blocked = new Set([...spent, ...bannedIn(game)]);
    if (isLocked(state, gameIndex) && (game.plannedPicks.length !== 5 || game.opponentPicks.length !== 5)) {
      return false;
    }
    if (!pools.opponent) {
      const c9Blocked = new Set([...blocked, ...game.opponentPicks]);
      if (bruteForceAssignments(pools.c9, game.plannedPicks, c9Blocked, 1).length === 0) return false;
      continue;
    }
    if (!bruteForceJointExists(pools.c9, pools.opponent, game.plannedPicks, game.opponentPicks, blocked)) {
      return false;
    }
  }
  return true;
}

export function referenceClassify(
  state: SeriesState,
  disruptions: readonly Disruption[],
  pools: { c9: RolePools; opponent: RolePools | null },
): DisruptionOutcomeKind {
  const next = applySequence(state, disruptions);
  if (!next) return "invalid-disruption";
  if (pools.opponent) {
    const touched = Array.from(new Set(disruptions.map((d) => d.gameIndex)));
    for (const gameIndex of touched) {
      const game = next.games.find((g) => g.gameIndex === gameIndex)!;
      const blocked = new Set([...spentBeforeGame(next, gameIndex), ...bannedIn(game)]);
      // Opponent-only check intentionally does NOT block unlocked C9 plannedPicks.
      if (bruteForceAssignments(pools.opponent, game.opponentPicks, blocked, 1).length === 0) {
        return "opponent-infeasible";
      }
    }
  }
  return referencePlanFeasible(next, pools) ? "valid-survives" : "valid-breaks-c9";
}

export function referenceCanonicalKey(disruptions: readonly Disruption[]): string {
  return [...disruptions]
    .map((d) => `g${d.gameIndex}:${d.kind}:${d.championId}`)
    .sort((a, b) => a.localeCompare(b))
    .join("|");
}

function referenceCandidates(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
): Disruption[] {
  const out: Disruption[] = [];
  const open = firstOpenGame(state);
  const projected = new Set(projectedGames(state));
  for (const game of state.games) {
    if (isLocked(state, game.gameIndex)) continue;
    if (game.gameIndex !== open?.gameIndex && !projected.has(game.gameIndex)) continue;
    const spent = new Set(spentBeforeGame(state, game.gameIndex));
    const denyIds = dedupe([...poolList(pools.c9), ...game.plannedPicks]).sort((a, b) => a.localeCompare(b));
    const pickIds = pools.opponent ? poolList(pools.opponent) : denyIds;
    for (const championId of denyIds) {
      if (spent.has(championId) || game.opponentPicks.includes(championId) || bannedIn(game).includes(championId)) continue;
      if (opponentCanStillBan(game)) out.push({ kind: "ban", championId, gameIndex: game.gameIndex });
    }
    for (const championId of pickIds) {
      if (spent.has(championId) || game.opponentPicks.includes(championId) || bannedIn(game).includes(championId)) continue;
      if (game.opponentPicks.length < 5) out.push({ kind: "pick", championId, gameIndex: game.gameIndex });
    }
  }
  return out;
}

export interface ReferenceStressSummary {
  baselineFeasible: boolean;
  tested: number;
  survived: number;
  broken: number;
  opponentInfeasible: number;
  singleActionBreaks: number;
  twoActionBreaks: number;
  outcomesByKey: Map<string, DisruptionOutcomeKind>;
  opponentInfeasibleKeys: Set<string>;
}

export function referenceStressEvaluate(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2,
): ReferenceStressSummary {
  const outcomesByKey = new Map<string, DisruptionOutcomeKind>();
  const opponentInfeasibleKeys = new Set<string>();
  const baselineFeasible = referencePlanFeasible(state, pools);
  if (!baselineFeasible) {
    return {
      baselineFeasible: false,
      tested: 0,
      survived: 0,
      broken: 0,
      opponentInfeasible: 0,
      singleActionBreaks: 0,
      twoActionBreaks: 0,
      outcomesByKey,
      opponentInfeasibleKeys,
    };
  }
  const cands = referenceCandidates(state, pools);
  let tested = 0;
  let survived = 0;
  let broken = 0;
  let opponentInfeasible = 0;
  let singleActionBreaks = 0;
  let twoActionBreaks = 0;

  const record = (seq: Disruption[], outcome: DisruptionOutcomeKind) => {
    const key = referenceCanonicalKey(seq);
    if (outcome === "invalid-disruption") return;
    outcomesByKey.set(key, outcome);
    if (outcome === "opponent-infeasible") {
      opponentInfeasible += 1;
      opponentInfeasibleKeys.add(key);
      return;
    }
    tested += 1;
    if (outcome === "valid-survives") {
      survived += 1;
    } else {
      broken += 1;
      if (seq.length === 1) singleActionBreaks += 1;
      else twoActionBreaks += 1;
    }
  };

  if (budget >= 1) {
    for (const c of cands) {
      record([c], referenceClassify(state, [c], pools));
    }
  }
  if (budget >= 2) {
    for (let i = 0; i < cands.length; i += 1) {
      for (let j = i + 1; j < cands.length; j += 1) {
        const fwd = [cands[i], cands[j]];
        const rev = [cands[j], cands[i]];
        const fwdOutcome = referenceClassify(state, fwd, pools);
        const revOutcome = referenceClassify(state, rev, pools);
        if (fwdOutcome === "invalid-disruption" && revOutcome === "invalid-disruption") continue;
        if (fwdOutcome !== "invalid-disruption" && revOutcome !== "invalid-disruption" && fwdOutcome === revOutcome) {
          record(fwd, fwdOutcome);
        } else {
          if (fwdOutcome !== "invalid-disruption") record(fwd, fwdOutcome);
          if (revOutcome !== "invalid-disruption") record(rev, revOutcome);
        }
      }
    }
  }

  return {
    baselineFeasible: true,
    tested,
    survived,
    broken,
    opponentInfeasible,
    singleActionBreaks,
    twoActionBreaks,
    outcomesByKey,
    opponentInfeasibleKeys,
  };
}
