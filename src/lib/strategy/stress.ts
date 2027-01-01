import { gameBans } from "@/lib/fearless/bans";
import { championName } from "@/lib/data/champions";
import { diagnoseRoleConflict } from "@/lib/draft/conflict";
import { evaluateJointFeasibility } from "@/lib/draft/joint-feasibility";
import { isGameLocked, withDerivedSpent } from "@/lib/fearless/locks";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole, SeriesState } from "@/lib/types";

export type DisruptionKind = "ban" | "pick";

export type DisruptionOutcomeKind =
  | "invalid-disruption"
  | "opponent-infeasible"
  | "valid-breaks-c9"
  | "valid-survives"
  | "insufficient-information"
  | "search-incomplete";

export interface Disruption {
  kind: DisruptionKind;
  championId: string;
  gameIndex: number;
}

export interface StressWitness {
  gameIndex: number;
  roles: CompetitiveRole[];
  explanation: string;
  championIds: string[];
}

export interface StressRepairChange {
  outgoingChampionId: string | null;
  incomingChampionId: string;
}

export interface StressRepair {
  gameIndex: number;
  outgoingChampionId: string | null;
  incomingChampionId: string;
  changes: StressRepairChange[];
  changedSelections: number;
  explanation: string;
  survivesSameDisruption: boolean;
  disruptionOutcomeAfterRepair: DisruptionOutcomeKind;
  preventsSameDisruption: boolean;
  /** The exact disruption set this repair was generated and evaluated for. */
  forDisruptions: Disruption[];
}

export interface ClassifiedDisruption {
  disruptions: Disruption[];
  key: string;
  outcome: DisruptionOutcomeKind;
  witness: StressWitness | null;
  state: SeriesState | null;
}

export interface StressResult {
  feasible: boolean;
  status: "already-impossible" | "survives-tested-actions" | "breaks-after-tested-actions" | "unknown-bounded" | "insufficient-information";
  /** Valid evaluated scenarios only (survivedDisruptions + brokenDisruptions). Excludes invalid and opponent-infeasible interventions. */
  testedDisruptions: number;
  survivedDisruptions: number;
  brokenDisruptions: number;
  invalidDisruptions: number;
  opponentInfeasibleDisruptions: number;
  opponentInfeasibleSets: Disruption[][];
  equivalentOrderingsCollapsed: number;
  insufficientInfoDisruptions: number;
  generatedCandidates: number;
  opponentFeasibilityScope: "checked" | "unavailable";
  skippedDisruptions: number;
  unevaluatedDisruptions: number;
  singleActionBreaks: number;
  twoActionBreaks: number;
  minimumBreakingBudget: number | null;
  breakingDisruptions: Disruption[];
  /** Every breaking action set found (with witness), unlike breakingDisruptions which is one representative set. */
  breakingSets: Array<{ disruptions: Disruption[]; witness: StressWitness | null }>;
  breakingDisruptionCount: number;
  storedWitnessCount: number;
  storedWitnesses: StressWitness[];
  evaluatedSets: Disruption[][];
  projected: boolean;
  witness: StressWitness | null;
  repairs: StressRepair[];
  /** Deduplicated union of repairs across all budget-1 breaking scenarios (not just ranked[0]). */
  candidateRepairs: StressRepair[];
  searchCoverage: string;
  bounded: boolean;
  explanation: string;
}

export function disruptionSetKey(disruptions: readonly Disruption[], orderSensitive = false): string {
  const parts = disruptions.map((item) => `g${item.gameIndex}:${item.kind}:${item.championId}`);
  return (orderSensitive ? parts : [...parts].sort((a, b) => a.localeCompare(b))).join("|");
}

function unique(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function poolIds(pools: RolePools): string[] {
  return unique(COMPETITIVE_ROLES.flatMap((role) => [...pools[role]])).sort((a, b) => a.localeCompare(b));
}

function projectedSpent(state: SeriesState, gameIndex: number): string[] {
  return state.games
    .filter((game) => game.gameIndex < gameIndex)
    .flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]);
}

function openGame(state: SeriesState) {
  return state.games.find((game) => !isGameLocked(state, game.gameIndex)) ?? null;
}

function hasBanSlot(game: SeriesState["games"][number]): boolean {
  const recorded = game.opponentBans?.length ?? 0;
  return (recorded > 0 ? recorded : game.priorityBans.length) < 5;
}

function gameListsFull(game: SeriesState["games"][number]): boolean {
  return game.plannedPicks.length >= 5 && game.opponentPicks.length >= 5 && game.priorityBans.length >= 5;
}

/** Later games are projected only after the open game's lists are full and earlier planned picks are treated as spent. */
function projectedLaterGames(state: SeriesState): number[] {
  const open = openGame(state);
  if (!open || !gameListsFull(open)) return [];
  return state.games
    .filter((game) => game.gameIndex > open.gameIndex && !isGameLocked(state, game.gameIndex))
    .map((game) => game.gameIndex);
}

function gameInStressScope(state: SeriesState, gameIndex: number): boolean {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) return false;
  if (isGameLocked(state, game.gameIndex) || game.plannedPicks.length > 0) return true;
  if (game.gameIndex === openGame(state)?.gameIndex) return true;
  return projectedLaterGames(state).includes(gameIndex);
}

function diagnoseGame(
  state: SeriesState,
  gameIndex: number,
  pools: { c9: RolePools; opponent: RolePools | null },
) {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) {
    return { feasible: false, roles: [...COMPETITIVE_ROLES], explanation: `Game ${gameIndex} is missing.`, championIds: [] as string[] };
  }
  const spent = projectedSpent(state, gameIndex);
  const blockedPlan = game.plannedPicks.filter((id) => spent.includes(id) || gameBans(game).includes(id) || game.opponentPicks.includes(id));
  if (blockedPlan.length > 0) {
    return {
      feasible: false,
      roles: [] as CompetitiveRole[],
      championIds: blockedPlan,
      explanation: `Game ${gameIndex} plan still lists ${blockedPlan.map(championName).join(", ")}, which is banned, spent, or taken by the opponent.`,
    };
  }
  const locked = isGameLocked(state, game.gameIndex);
  const diagnosis = evaluateJointFeasibility({
    c9Picks: game.plannedPicks,
    opponentPicks: game.opponentPicks,
    c9Pools: pools.c9,
    opponentPools: pools.opponent,
    unavailableChampionIds: spent,
    bannedChampionIds: gameBans(game),
    requireComplete: locked,
    label: `Game ${gameIndex}`,
  });
  return {
    feasible: diagnosis.feasible,
    roles: diagnosis.roles,
    championIds: diagnosis.championIds,
    explanation: diagnosis.explanation,
    status: diagnosis.status,
  };
}

function seriesLegalityWitness(state: SeriesState): StressWitness | null {
  const spent = new Set<string>();
  for (const game of state.games) {
    const seen = new Set<string>();
    for (const championId of [...game.plannedPicks, ...game.opponentPicks]) {
      if (spent.has(championId)) {
        return {
          gameIndex: game.gameIndex,
          roles: [],
          championIds: [championId],
          explanation: `Game ${game.gameIndex} still lists ${championName(championId)}, which was already picked earlier in the series.`,
        };
      }
      if (seen.has(championId)) {
        return {
          gameIndex: game.gameIndex,
          roles: [],
          championIds: [championId],
          explanation: `Game ${game.gameIndex} lists ${championName(championId)} for both teams.`,
        };
      }
      seen.add(championId);
    }
    for (const championId of gameBans(game)) {
      if (game.plannedPicks.includes(championId) || game.opponentPicks.includes(championId)) {
        return {
          gameIndex: game.gameIndex,
          roles: [],
          championIds: [championId],
          explanation: `Game ${game.gameIndex} planned ${championName(championId)}, and that champion is also banned, so the recorded plan is no longer legal.`,
        };
      }
    }
    for (const championId of [...game.plannedPicks, ...game.opponentPicks]) spent.add(championId);
  }
  return null;
}

export function evaluatePlanFeasibility(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
): { feasible: boolean; witness: StressWitness | null } {
  const illegal = seriesLegalityWitness(state);
  if (illegal) return { feasible: false, witness: illegal };
  for (const game of state.games) {
    if (!gameInStressScope(state, game.gameIndex)) continue;
    const diagnosis = diagnoseGame(state, game.gameIndex, pools);
    if (!diagnosis.feasible) {
      return {
        feasible: false,
        witness: {
          gameIndex: game.gameIndex,
          roles: diagnosis.roles,
          championIds: diagnosis.championIds,
          explanation: diagnosis.explanation,
        },
      };
    }
  }
  return { feasible: true, witness: null };
}

function applyDisruption(state: SeriesState, disruption: Disruption): SeriesState | null {
  const game = state.games.find((candidate) => candidate.gameIndex === disruption.gameIndex);
  if (!game || isGameLocked(state, game.gameIndex)) return null;
  const spent = new Set(projectedSpent(state, game.gameIndex));
  if (spent.has(disruption.championId)) return null;
  if (disruption.kind === "ban") {
    if (gameBans(game).includes(disruption.championId) || !hasBanSlot(game)) return null;
    if (game.opponentPicks.includes(disruption.championId)) return null;
    return {
      ...state,
      games: state.games.map((candidate) => candidate.gameIndex === game.gameIndex
        // With recorded bans, a hypothetical one takes one of the opponent's remaining slots.
        ? (candidate.opponentBans?.length
          ? { ...candidate, opponentBans: [...candidate.opponentBans, disruption.championId] }
          : { ...candidate, priorityBans: [...candidate.priorityBans, disruption.championId] })
        : candidate),
    };
  }
  if (game.opponentPicks.includes(disruption.championId) || game.opponentPicks.length >= 5) return null;
  if (gameBans(game).includes(disruption.championId)) return null;
  return {
    ...state,
    games: state.games.map((candidate) => candidate.gameIndex === game.gameIndex
      ? { ...candidate, opponentPicks: [...candidate.opponentPicks, disruption.championId] }
      : candidate),
  };
}

function candidateDisruptions(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
): Disruption[] {
  const disruptions: Disruption[] = [];
  for (const game of state.games) {
    if (isGameLocked(state, game.gameIndex)) continue;
    const open = openGame(state);
    const projected = projectedLaterGames(state).includes(game.gameIndex);
    const relevantPlan = game.gameIndex === open?.gameIndex || projected;
    if (!relevantPlan) continue;
    const spent = new Set(projectedSpent(state, game.gameIndex));
    const denyIds = Array.from(new Set([...poolIds(pools.c9), ...game.plannedPicks])).sort((a, b) => a.localeCompare(b));
    const pickIds = pools.opponent
      ? poolIds(pools.opponent)
      : denyIds;
    for (const championId of denyIds) {
      if (spent.has(championId) || game.opponentPicks.includes(championId) || gameBans(game).includes(championId)) continue;
      if (hasBanSlot(game)) disruptions.push({ kind: "ban", championId, gameIndex: game.gameIndex });
    }
    for (const championId of pickIds) {
      if (spent.has(championId) || game.opponentPicks.includes(championId) || gameBans(game).includes(championId)) continue;
      if (game.opponentPicks.length < 5) disruptions.push({ kind: "pick", championId, gameIndex: game.gameIndex });
    }
  }
  return disruptions;
}

function withDisruption(state: SeriesState, disruptions: readonly Disruption[]): SeriesState | null {
  let next: SeriesState | null = state;
  for (const disruption of disruptions) {
    if (!next) return null;
    next = applyDisruption(next, disruption);
  }
  return next;
}

function opponentOnlyConflictWitness(
  state: SeriesState,
  pools: RolePools,
  gameIndex: number,
): StressWitness | null {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game || isGameLocked(state, game.gameIndex)) return null;
  const spent = projectedSpent(state, gameIndex);
  // Opponent-only feasibility keeps existing opponent selections mandatory and
  // respects spent champions and current bans, without reserving unlocked C9
  // coaching intentions (those remain contestable until locked).
  const diagnosis = diagnoseRoleConflict({
    pools,
    assignedChampionIds: game.opponentPicks,
    unavailableChampionIds: spent,
    bannedChampionIds: gameBans(game),
    label: `Game ${gameIndex} opponent`,
  });
  if (diagnosis.feasible) return null;

  const mandatory = unique(game.opponentPicks);
  const restricted = mandatory.map((championId) => ({
    championId,
    roles: COMPETITIVE_ROLES.filter((role) => (pools[role] ?? []).includes(championId)),
  }));
  const bySingleRole = new Map<CompetitiveRole, string[]>();
  for (const item of restricted) {
    if (item.roles.length === 1) {
      const list = bySingleRole.get(item.roles[0]) ?? [];
      list.push(item.championId);
      bySingleRole.set(item.roles[0], list);
    }
  }
  const sharedExclusive = [...bySingleRole.entries()].find(([, ids]) => ids.length > 1);
  if (sharedExclusive) {
    const [role, ids] = sharedExclusive;
    return {
      gameIndex,
      roles: [role],
      championIds: ids,
      explanation: `Game ${gameIndex} opponent cannot retain ${ids.map(championName).join(" and ")}: both can only fill ${role} in the opponent's configured pool.`,
    };
  }
  return {
    gameIndex,
    roles: diagnosis.uncoveredRoles,
    championIds: diagnosis.witness?.championIds ?? mandatory,
    explanation: diagnosis.explanation,
  };
}

/**
 * Classify a disruption sequence against an immutable scenario state:
 * 1. Validate structural legality.
 * 2. Check opponent-only completion feasibility (without reserving unlocked C9 intentions).
 * 3. Check C9 and joint completion feasibility.
 */
export function classifyDisruption(
  state: SeriesState,
  disruptions: readonly Disruption[],
  pools: { c9: RolePools | null; opponent: RolePools | null },
): ClassifiedDisruption {
  const key = disruptionSetKey(disruptions, true);
  const next = withDisruption(state, disruptions);
  if (!next) {
    return {
      disruptions: disruptions.map((item) => ({ ...item })),
      key,
      outcome: "invalid-disruption",
      witness: null,
      state: null,
    };
  }
  if (!pools.c9) {
    return {
      disruptions: disruptions.map((item) => ({ ...item })),
      key,
      outcome: "insufficient-information",
      witness: {
        gameIndex: disruptions[0]?.gameIndex ?? 1,
        roles: [...COMPETITIVE_ROLES],
        championIds: [],
        explanation: "C9 role pools are unavailable, so plan feasibility cannot be determined.",
      },
      state: next,
    };
  }
  if (pools.opponent) {
    const touchedGames = Array.from(new Set(disruptions.map((item) => item.gameIndex))).sort((a, b) => a - b);
    for (const gameIndex of touchedGames) {
      const oppWitness = opponentOnlyConflictWitness(next, pools.opponent, gameIndex);
      if (oppWitness) {
        return {
          disruptions: disruptions.map((item) => ({ ...item })),
          key,
          outcome: "opponent-infeasible",
          witness: oppWitness,
          state: next,
        };
      }
    }
  }
  const feasibility = evaluatePlanFeasibility(next, { c9: pools.c9, opponent: pools.opponent });
  return {
    disruptions: disruptions.map((item) => ({ ...item })),
    key,
    outcome: feasibility.feasible ? "valid-survives" : "valid-breaks-c9",
    witness: feasibility.witness,
    state: next,
  };
}

function repairOutcome(
  original: SeriesState,
  repair: StressRepair,
  disruptions: readonly Disruption[],
  pools: { c9: RolePools; opponent: RolePools | null },
): { survivesSameDisruption: boolean; outcome: DisruptionOutcomeKind; preventsSameDisruption: boolean } {
  const repaired = previewRepair(original, repair);
  if (!evaluatePlanFeasibility(repaired, pools).feasible) {
    return { survivesSameDisruption: false, outcome: "valid-breaks-c9", preventsSameDisruption: false };
  }
  if (disruptions.length === 0) {
    return { survivesSameDisruption: true, outcome: "valid-survives", preventsSameDisruption: false };
  }
  const classified = classifyDisruption(repaired, disruptions, pools);
  return {
    survivesSameDisruption: classified.outcome === "valid-survives",
    outcome: classified.outcome,
    preventsSameDisruption: classified.outcome === "invalid-disruption" || classified.outcome === "opponent-infeasible",
  };
}

function repairsForGame(
  original: SeriesState,
  broken: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  disruptions: readonly Disruption[],
  gameIndex: number,
): StressRepair[] {
  const game = broken.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game || isGameLocked(broken, game.gameIndex)) return [];
  const spent = new Set([
    ...projectedSpent(broken, game.gameIndex),
    ...game.opponentPicks,
    ...gameBans(game),
  ]);
  const witnessRoles = new Set(
    evaluatePlanFeasibility(broken, pools).witness?.roles ?? [],
  );
  const roleCandidates = poolIds(pools.c9).filter((id) => !spent.has(id) && (
    witnessRoles.size === 0
    || [...witnessRoles].some((role) => (pools.c9[role] ?? []).includes(id))
  ));
  const candidates = roleCandidates.length > 0 ? roleCandidates : poolIds(pools.c9).filter((id) => !spent.has(id));
  const repairs: StressRepair[] = [];
  const outgoingOptions = game.plannedPicks.length > 0 ? [...game.plannedPicks].sort((a, b) => a.localeCompare(b)) : [null];

  const consider = (
    changes: StressRepairChange[],
    plannedPicks: string[],
    explanation: string,
  ) => {
    const repaired: SeriesState = {
      ...broken,
      games: broken.games.map((candidate) => candidate.gameIndex === game.gameIndex
        ? { ...candidate, plannedPicks }
        : candidate),
    };
    if (!evaluatePlanFeasibility(repaired, pools).feasible) return;
    const repair: StressRepair = {
      gameIndex: game.gameIndex,
      outgoingChampionId: changes[0]?.outgoingChampionId ?? null,
      incomingChampionId: changes[0]?.incomingChampionId ?? plannedPicks[0] ?? "",
      changes,
      changedSelections: changes.length,
      explanation,
      survivesSameDisruption: false,
      disruptionOutcomeAfterRepair: "valid-breaks-c9",
      preventsSameDisruption: false,
      forDisruptions: [...disruptions],
    };
    const evaluated = repairOutcome(original, repair, disruptions, pools);
    repair.survivesSameDisruption = evaluated.survivesSameDisruption;
    repair.disruptionOutcomeAfterRepair = evaluated.outcome;
    repair.preventsSameDisruption = evaluated.preventsSameDisruption;
    repairs.push(repair);
  };

  for (const outgoing of outgoingOptions) {
    for (const incoming of candidates) {
      if (game.plannedPicks.includes(incoming)) continue;
      const plannedPicks = outgoing
        ? game.plannedPicks.map((id) => (id === outgoing ? incoming : id))
        : [...game.plannedPicks, incoming];
      if (plannedPicks.length > 5 || new Set(plannedPicks).size !== plannedPicks.length) continue;
      consider(
        [{ outgoingChampionId: outgoing, incomingChampionId: incoming }],
        plannedPicks,
        outgoing
          ? `Replace ${championName(outgoing)} with ${championName(incoming)} in Game ${game.gameIndex}.`
          : `Add ${championName(incoming)} in Game ${game.gameIndex}.`,
      );
    }
  }

  if (repairs.length === 0 && game.plannedPicks.length >= 2) {
    for (let i = 0; i < game.plannedPicks.length; i += 1) {
      for (let j = i + 1; j < game.plannedPicks.length; j += 1) {
        for (const first of candidates) {
          for (const second of candidates) {
            if (first === second) continue;
            const plannedPicks = game.plannedPicks.map((id, index) => {
              if (index === i) return first;
              if (index === j) return second;
              return id;
            });
            if (new Set(plannedPicks).size !== plannedPicks.length) continue;
            if (plannedPicks.some((id) => spent.has(id))) continue;
            consider(
              [
                { outgoingChampionId: game.plannedPicks[i], incomingChampionId: first },
                { outgoingChampionId: game.plannedPicks[j], incomingChampionId: second },
              ],
              plannedPicks,
              `Replace ${championName(game.plannedPicks[i])} with ${championName(first)} and ${championName(game.plannedPicks[j])} with ${championName(second)} in Game ${game.gameIndex}.`,
            );
          }
        }
      }
    }
  }

  return repairs.sort((a, b) => {
    const aRank = a.survivesSameDisruption ? 0 : a.preventsSameDisruption ? 1 : 2;
    const bRank = b.survivesSameDisruption ? 0 : b.preventsSameDisruption ? 1 : 2;
    return a.changedSelections - b.changedSelections || aRank - bRank || a.incomingChampionId.localeCompare(b.incomingChampionId);
  });
}

function repairsFor(
  original: SeriesState,
  broken: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  disruptions: readonly Disruption[],
): StressRepair[] {
  const targetIndex = disruptions[0]?.gameIndex
    ?? openGame(broken)?.gameIndex
    ?? broken.games.find((candidate) => candidate.plannedPicks.length > 0)?.gameIndex;
  if (!targetIndex) return [];
  const direct = repairsForGame(original, broken, pools, disruptions, targetIndex);
  if (direct.some((repair) => repair.survivesSameDisruption || repair.preventsSameDisruption)) return direct;

  const earlier: StressRepair[] = [];
  for (const game of broken.games) {
    if (game.gameIndex >= targetIndex || isGameLocked(broken, game.gameIndex) || game.plannedPicks.length === 0) continue;
    earlier.push(...repairsForGame(original, broken, pools, disruptions, game.gameIndex));
  }
  return [...direct, ...earlier]
    .sort((a, b) => {
      const aRank = a.survivesSameDisruption ? 0 : a.preventsSameDisruption ? 1 : 2;
      const bRank = b.survivesSameDisruption ? 0 : b.preventsSameDisruption ? 1 : 2;
      return aRank - bRank || a.changedSelections - b.changedSelections || b.gameIndex - a.gameIndex || a.incomingChampionId.localeCompare(b.incomingChampionId);
    })
    .slice(0, 6);
}

/**
 * Enumerate legal opponent bans and picks against the configured C9 pool.
 * Survival counts are scenario counts, not win probabilities.
 * Planned but unlocked selections can be banned or taken; locked games cannot.
 */
export function stressTestPlan(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2 = 1,
  /** Searches that only count responses skip repair suggestions, which dominate the run time. */
  { suggestRepairs = true }: { suggestRepairs?: boolean } = {},
): StressResult {
  const repairsWanted = suggestRepairs ? repairsFor : () => [];
  const projected = projectedLaterGames(state).length > 0;
  const opponentFeasibilityScope: "checked" | "unavailable" = pools.opponent ? "checked" : "unavailable";
  const baseline = evaluatePlanFeasibility(state, pools);
  if (!baseline.feasible) {
    const alreadyRepairs = repairsWanted(state, state, pools, []);
    return {
      feasible: false,
      status: "already-impossible",
      testedDisruptions: 0,
      survivedDisruptions: 0,
      brokenDisruptions: 0,
      invalidDisruptions: 0,
      opponentInfeasibleDisruptions: 0,
      opponentInfeasibleSets: [],
      equivalentOrderingsCollapsed: 0,
      insufficientInfoDisruptions: 0,
      generatedCandidates: 0,
      opponentFeasibilityScope,
      skippedDisruptions: 0,
      unevaluatedDisruptions: 0,
      singleActionBreaks: 0,
      twoActionBreaks: 0,
      minimumBreakingBudget: 0,
      breakingDisruptions: [],
      breakingSets: [],
      breakingDisruptionCount: 0,
      storedWitnessCount: baseline.witness ? 1 : 0,
      storedWitnesses: baseline.witness ? [baseline.witness] : [],
      evaluatedSets: [],
      projected,
      witness: baseline.witness,
      repairs: alreadyRepairs,
      candidateRepairs: alreadyRepairs,
      searchCoverage: "No opponent action was required. The current plan is already infeasible.",
      bounded: false,
      explanation: baseline.witness?.explanation ?? "The current plan cannot cover the required roles.",
    };
  }

  const candidates = candidateDisruptions(state, pools);
  let generatedCandidates = 0;
  let tested = 0;
  let survived = 0;
  let brokenCount = 0;
  let invalid = 0;
  let opponentInfeasible = 0;
  let equivalentCollapsed = 0;
  let insufficientInfo = 0;
  let skipped = 0;
  let unevaluated = 0;
  let singleActionBreaks = 0;
  let twoActionBreaks = 0;
  let breaking: Disruption[] = [];
  let witness: StressWitness | null = null;
  let brokenState: SeriesState | null = null;
  const budgetOneBreaks: Array<{ disruptions: Disruption[]; witness: StressWitness | null; broken: SeriesState }> = [];
  const storedWitnesses: StressWitness[] = [];
  const evaluatedSets: Disruption[][] = [];
  const breakingSets: Array<{ disruptions: Disruption[]; witness: StressWitness | null }> = [];
  const opponentInfeasibleSets: Disruption[][] = [];

  const recordClassified = (classified: ClassifiedDisruption) => {
    if (classified.outcome === "invalid-disruption") {
      invalid += 1;
      return;
    }
    if (classified.outcome === "opponent-infeasible") {
      opponentInfeasible += 1;
      opponentInfeasibleSets.push(classified.disruptions);
      return;
    }
    if (classified.outcome === "insufficient-information") {
      insufficientInfo += 1;
      return;
    }
    if (classified.outcome === "search-incomplete") {
      unevaluated += 1;
      return;
    }
    tested += 1;
    evaluatedSets.push(classified.disruptions);
    if (classified.outcome === "valid-survives") {
      survived += 1;
      return;
    }
    brokenCount += 1;
    breakingSets.push({ disruptions: classified.disruptions, witness: classified.witness });
    if (classified.disruptions.length === 1) {
      singleActionBreaks += 1;
      if (classified.state) {
        budgetOneBreaks.push({ disruptions: classified.disruptions, witness: classified.witness, broken: classified.state });
      }
    } else {
      twoActionBreaks += 1;
    }
    if (classified.witness && storedWitnesses.length < 6) storedWitnesses.push(classified.witness);
    if (breaking.length === 0 || classified.disruptions.length < breaking.length) {
      breaking = classified.disruptions;
      witness = classified.witness;
      brokenState = classified.state;
    }
  };

  let bounded = false;
  if (budget >= 1) {
    for (const disruption of candidates) {
      generatedCandidates += 1;
      recordClassified(classifyDisruption(state, [disruption], pools));
    }
  }
  if (budget >= 2) {
    const pairLimit = 6000;
    const totalPairs = (candidates.length * (candidates.length - 1)) / 2;
    let pairs = 0;
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        pairs += 1;
        if (pairs > pairLimit) {
          bounded = true;
          const remaining = totalPairs - (pairs - 1);
          generatedCandidates += remaining;
          unevaluated += remaining;
          break;
        }
        const forward = [candidates[i], candidates[j]];
        const reverse = [candidates[j], candidates[i]];
        const forwardClassified = classifyDisruption(state, forward, pools);
        const reverseClassified = classifyDisruption(state, reverse, pools);
        if (forwardClassified.outcome === "invalid-disruption" && reverseClassified.outcome === "invalid-disruption") {
          generatedCandidates += 1;
          skipped += 1;
          invalid += 1;
          continue;
        }
        if (
          forwardClassified.outcome !== "invalid-disruption"
          && reverseClassified.outcome !== "invalid-disruption"
          && forwardClassified.outcome === reverseClassified.outcome
        ) {
          generatedCandidates += 2;
          equivalentCollapsed += 1;
          recordClassified(forwardClassified);
          continue;
        }
        generatedCandidates += 2;
        if (forwardClassified.outcome === "invalid-disruption") {
          skipped += 1;
          invalid += 1;
        } else {
          recordClassified(forwardClassified);
        }
        if (reverseClassified.outcome === "invalid-disruption") {
          skipped += 1;
          invalid += 1;
        } else {
          recordClassified(reverseClassified);
        }
      }
      if (bounded) break;
    }
  }

  if (tested !== survived + brokenCount) {
    throw new Error(`Stress accounting drifted: evaluated ${tested}, survived ${survived}, broken ${brokenCount}.`);
  }
  if (brokenCount !== singleActionBreaks + twoActionBreaks) {
    throw new Error(`Stress break breakdown drifted: broken ${brokenCount}, single ${singleActionBreaks}, two ${twoActionBreaks}.`);
  }
  if (generatedCandidates !== tested + opponentInfeasible + invalid + equivalentCollapsed + insufficientInfo + unevaluated) {
    throw new Error(
      `Stress candidate accounting drifted: generated ${generatedCandidates}, accounted ${tested + opponentInfeasible + invalid + equivalentCollapsed + insufficientInfo + unevaluated}.`,
    );
  }

  const opponentScopeNote = opponentFeasibilityScope === "unavailable"
    ? " Opponent role pools are unavailable, so opponent-only feasibility was not checked (C9-only check)."
    : "";
  const excludedNote = opponentInfeasible > 0
    ? ` ${opponentInfeasible} opponent-infeasible action set${opponentInfeasible === 1 ? " was" : "s were"} excluded because the opponent could not complete five roles.`
    : "";

  if (breaking.length === 0) {
    const open = openGame(state);
    const listsFull = Boolean(open && gameListsFull(open) && projectedLaterGames(state).length === 0);
    return {
      feasible: true,
      status: bounded ? "unknown-bounded" : "survives-tested-actions",
      testedDisruptions: tested,
      survivedDisruptions: survived,
      brokenDisruptions: 0,
      invalidDisruptions: invalid,
      opponentInfeasibleDisruptions: opponentInfeasible,
      opponentInfeasibleSets,
      equivalentOrderingsCollapsed: equivalentCollapsed,
      insufficientInfoDisruptions: insufficientInfo,
      generatedCandidates,
      opponentFeasibilityScope,
      skippedDisruptions: skipped,
      unevaluatedDisruptions: unevaluated,
      singleActionBreaks: 0,
      twoActionBreaks: 0,
      minimumBreakingBudget: null,
      breakingDisruptions: [],
      breakingSets: [],
      breakingDisruptionCount: 0,
      storedWitnessCount: 0,
      storedWitnesses: [],
      evaluatedSets,
      projected,
      witness: null,
      repairs: [],
      candidateRepairs: [],
      searchCoverage: bounded
        ? `Search stopped after ${tested} valid opponent action sets. ${unevaluated} pair candidates were not evaluated.${excludedNote}${opponentScopeNote} This bounded result is not a proven global survival claim. Survival remains a scenario count, not a win probability.`
        : `Tested ${tested} valid legal opponent action set${tested === 1 ? "" : "s"} within budget ${budget}.${excludedNote}${opponentScopeNote} Survival is a scenario count, not a win probability.`,
      bounded,
      explanation: tested === 0
        ? budget === 0
          ? "The current plan was checked with no extra opponent interference. No opponent actions were tested."
          : listsFull
            ? `Game ${open?.gameIndex} lists are full. Lock that game to test later reserved plans. No later unlocked game can receive an opponent action yet.`
            : opponentInfeasible > 0
              ? `No valid opponent action set remained after excluding ${opponentInfeasible} opponent-infeasible set${opponentInfeasible === 1 ? "" : "s"}.`
              : "No legal opponent action was available to test."
        : bounded
          ? `No breaking disruption was found in the bounded search of ${tested} valid action sets.`
          : `The plan survived all ${tested} valid tested disruptions within budget ${budget}.`,
    };
  }

  let repairs = brokenState ? repairsWanted(state, brokenState, pools, breaking) : [];
  let candidateRepairs: StressRepair[] = repairs;
  if (budgetOneBreaks.length > 0) {
    const ranked = budgetOneBreaks
      .map((item) => ({
        ...item,
        repairs: repairsWanted(state, item.broken, pools, item.disruptions),
      }))
      .sort((a, b) => {
        const aRank = a.repairs.some((repair) => repair.survivesSameDisruption)
          ? 0
          : a.repairs.some((repair) => repair.preventsSameDisruption)
            ? 1
            : 2;
        const bRank = b.repairs.some((repair) => repair.survivesSameDisruption)
          ? 0
          : b.repairs.some((repair) => repair.preventsSameDisruption)
            ? 1
            : 2;
        return aRank - bRank || a.disruptions[0].championId.localeCompare(b.disruptions[0].championId);
      });
    const chosen = ranked[0];
    breaking = chosen.disruptions;
    witness = chosen.witness;
    brokenState = chosen.broken;
    repairs = chosen.repairs;
    const seenEdits = new Set<string>();
    const unionRepairs: StressRepair[] = [];
    for (const entry of ranked) {
      for (const r of entry.repairs) {
        const key = `g${r.gameIndex}:${[...r.changes]
          .map((c) => `${c.outgoingChampionId ?? "none"}->${c.incomingChampionId}`)
          .sort((a, b) => a.localeCompare(b))
          .join(",")}`;
        if (seenEdits.has(key)) continue;
        seenEdits.add(key);
        unionRepairs.push(r);
      }
    }
    candidateRepairs = unionRepairs;
  }

  const names = breaking.map((item) => `${item.kind} ${championName(item.championId)} in Game ${item.gameIndex}`).join(" and ");
  const breakingWitness = witness as StressWitness | null;
  const witnessText = breakingWitness === null
    ? "no legal five-role assignment remains."
    : breakingWitness.explanation;
  const projectionNote = projected
    ? " Later games are tested as a projection: earlier planned picks are treated as spent, and the opponent acts in the later unlocked game."
    : "";
  return {
    feasible: true,
    status: "breaks-after-tested-actions",
    testedDisruptions: tested,
    survivedDisruptions: survived,
    brokenDisruptions: brokenCount,
    invalidDisruptions: invalid,
    opponentInfeasibleDisruptions: opponentInfeasible,
    opponentInfeasibleSets,
    equivalentOrderingsCollapsed: equivalentCollapsed,
    insufficientInfoDisruptions: insufficientInfo,
    generatedCandidates,
    opponentFeasibilityScope,
    skippedDisruptions: skipped,
    unevaluatedDisruptions: unevaluated,
    singleActionBreaks,
    twoActionBreaks,
    minimumBreakingBudget: breaking.length,
    breakingDisruptions: breaking,
    breakingSets,
    breakingDisruptionCount: brokenCount,
    storedWitnessCount: storedWitnesses.length,
    storedWitnesses,
    evaluatedSets,
    projected,
    witness: breakingWitness,
    repairs,
    candidateRepairs,
    searchCoverage: `Searched ${tested} valid legal opponent bans and picks against the configured pools, budget ${budget}. ${survived} survived. ${brokenCount} valid action set${brokenCount === 1 ? "" : "s"} broke the plan (${singleActionBreaks} single-action, ${twoActionBreaks} two-action).${excludedNote}${opponentScopeNote} ${storedWitnesses.length} representative witness${storedWitnesses.length === 1 ? "" : "es"} stored. This is a scenario count, not a win probability.${projectionNote}${bounded ? " The pair search stopped at its bound, so this is not a proven smallest global break." : ""}`,
    bounded,
    explanation: `The plan is feasible now. If the opponent uses ${names}, ${witnessText}`,
  };
}

export interface MatchedDisruptionComparison {
  matchedTested: number;
  matchedSurvived: number;
  matchedBroken: number;
  noLongerLegal: number;
  newlyOpponentInfeasible: number;
  insufficientInfo: number;
  newlyLegalCount: number;
  repairedSearchTested: number;
  repairedSearchBroken: number;
  repairedSearchOpponentInfeasible: number;
  matchedKeys: string[];
  noLongerLegalSets: Disruption[][];
  newlyOpponentInfeasibleSets: Disruption[][];
  newlyLegalSets: Disruption[][];
  newlyLegalOrIllegal: boolean;
}

/** Re-score the exact original intervention identities on a repaired plan before comparing search totals. */
export function compareMatchedDisruptions(
  repaired: SeriesState,
  originalSets: readonly (readonly Disruption[])[],
  pools: { c9: RolePools; opponent: RolePools | null },
  repairedSearch: Pick<StressResult, "testedDisruptions" | "breakingDisruptionCount"> & Partial<Pick<StressResult, "evaluatedSets" | "opponentInfeasibleDisruptions">>,
): MatchedDisruptionComparison {
  let matchedTested = 0;
  let matchedSurvived = 0;
  let matchedBroken = 0;
  let noLongerLegal = 0;
  let newlyOpponentInfeasible = 0;
  let insufficientInfo = 0;
  const matchedKeys: string[] = [];
  const noLongerLegalSets: Disruption[][] = [];
  const newlyOpponentInfeasibleSets: Disruption[][] = [];
  const originalKeySet = new Set<string>();

  for (const disruptions of originalSets) {
    const unorderedKey = disruptionSetKey(disruptions, false);
    originalKeySet.add(unorderedKey);
    const classified = classifyDisruption(repaired, disruptions, pools);
    if (classified.outcome === "invalid-disruption") {
      noLongerLegal += 1;
      noLongerLegalSets.push(classified.disruptions);
      continue;
    }
    if (classified.outcome === "opponent-infeasible") {
      newlyOpponentInfeasible += 1;
      newlyOpponentInfeasibleSets.push(classified.disruptions);
      continue;
    }
    if (classified.outcome === "insufficient-information") {
      insufficientInfo += 1;
      continue;
    }
    matchedTested += 1;
    matchedKeys.push(classified.key);
    if (classified.outcome === "valid-survives") matchedSurvived += 1;
    else matchedBroken += 1;
  }

  const newlyLegalSets: Disruption[][] = [];
  for (const candidate of repairedSearch.evaluatedSets ?? []) {
    const key = disruptionSetKey(candidate, false);
    if (!originalKeySet.has(key)) {
      newlyLegalSets.push(candidate.map((item) => ({ ...item })));
    }
  }
  const newlyLegalCount = repairedSearch.evaluatedSets
    ? newlyLegalSets.length
    : Math.max(0, repairedSearch.testedDisruptions - matchedTested);

  return {
    matchedTested,
    matchedSurvived,
    matchedBroken,
    noLongerLegal,
    newlyOpponentInfeasible,
    insufficientInfo,
    newlyLegalCount,
    repairedSearchTested: repairedSearch.testedDisruptions,
    repairedSearchBroken: repairedSearch.breakingDisruptionCount,
    repairedSearchOpponentInfeasible: repairedSearch.opponentInfeasibleDisruptions ?? 0,
    matchedKeys,
    noLongerLegalSets,
    newlyOpponentInfeasibleSets,
    newlyLegalSets,
    newlyLegalOrIllegal:
      noLongerLegal > 0
      || newlyOpponentInfeasible > 0
      || insufficientInfo > 0
      || newlyLegalCount > 0
      || repairedSearch.testedDisruptions !== originalSets.length,
  };
}

export function previewRepair(state: SeriesState, repair: StressRepair): SeriesState {
  const game = state.games.find((candidate) => candidate.gameIndex === repair.gameIndex);
  if (!game || isGameLocked(state, repair.gameIndex as 1 | 2 | 3 | 4 | 5)) return state;
  const changes = repair.changes?.length
    ? repair.changes
    : [{ outgoingChampionId: repair.outgoingChampionId, incomingChampionId: repair.incomingChampionId }];
  let plannedPicks = [...game.plannedPicks];
  for (const change of changes) {
    plannedPicks = change.outgoingChampionId
      ? plannedPicks.map((id) => (id === change.outgoingChampionId ? change.incomingChampionId : id))
      : plannedPicks.includes(change.incomingChampionId)
        ? plannedPicks
        : [...plannedPicks, change.incomingChampionId];
  }
  return {
    ...state,
    games: state.games.map((candidate) => candidate.gameIndex === repair.gameIndex
      ? { ...candidate, plannedPicks }
      : candidate),
  };
}

export function applyDisruptionForPreview(state: SeriesState, disruption: Disruption): SeriesState | null {
  return applyDisruption(state, disruption);
}

export function applyDisruptionsForPreview(state: SeriesState, disruptions: readonly Disruption[]): SeriesState | null {
  return withDisruption(state, disruptions);
}

export interface CounterfactualSwap {
  gameIndex: 1 | 2 | 3 | 4 | 5;
  outgoingChampionId: string;
  incomingChampionId: string;
  beforeBroken: number;
  afterBroken: number;
  beforeTested: number;
  afterTested: number;
  reduction: number;
  /** Fresh counterfactual copy; the original locked reference state is never mutated. */
  state: SeriesState;
}

/**
 * Automatically search earlier games for single-pick counterfactual substitutions
 * that reduce future breaking disruptions under identical role pools, opponent pool,
 * locked opponent picks, and disruption budget. The original locked state is kept
 * strictly immutable.
 */
export function discoverEarlierGameCounterfactuals(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2 = 1,
  maxResults = 5,
): CounterfactualSwap[] {
  const before = stressTestPlan(state, pools, budget, { suggestRepairs: false });
  if (!before.feasible || before.breakingDisruptionCount === 0) return [];

  const target = openGame(state);
  const maxGame = target ? target.gameIndex - 1 : state.games.length;
  const allC9 = poolIds(pools.c9);
  const pickedAnywhere = new Set(
    state.games.flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]),
  );

  const found: CounterfactualSwap[] = [];
  for (const game of state.games) {
    if (game.gameIndex > maxGame || game.plannedPicks.length === 0) continue;
    // Under Fearless rules, only THAT game's bans block picks in that game;
    // previous-game bans never permanently spend champions.
    const sameGameBans = new Set(gameBans(game));
    for (const outgoing of game.plannedPicks) {
      for (const incoming of allC9) {
        if (incoming === outgoing || pickedAnywhere.has(incoming) || sameGameBans.has(incoming)) continue;
        const candidateState: SeriesState = {
          ...state,
          games: state.games.map((g) =>
            g.gameIndex === game.gameIndex
              ? { ...g, plannedPicks: g.plannedPicks.map((id) => (id === outgoing ? incoming : id)) }
              : g,
          ),
        };
        if (!evaluatePlanFeasibility(candidateState, pools).feasible) continue;
        const after = stressTestPlan(candidateState, pools, budget, { suggestRepairs: false });
        if (!after.feasible || after.breakingDisruptionCount >= before.breakingDisruptionCount) continue;
        found.push({
          gameIndex: game.gameIndex,
          outgoingChampionId: outgoing,
          incomingChampionId: incoming,
          beforeBroken: before.breakingDisruptionCount,
          afterBroken: after.breakingDisruptionCount,
          beforeTested: before.testedDisruptions,
          afterTested: after.testedDisruptions,
          reduction: before.breakingDisruptionCount - after.breakingDisruptionCount,
          state: withDerivedSpent(candidateState),
        });
      }
    }
  }

  found.sort(
    (a, b) =>
      a.afterBroken - b.afterBroken
      || b.reduction - a.reduction
      || a.gameIndex - b.gameIndex
      || a.outgoingChampionId.localeCompare(b.outgoingChampionId)
      || a.incomingChampionId.localeCompare(b.incomingChampionId),
  );
  return found.slice(0, maxResults);
}
