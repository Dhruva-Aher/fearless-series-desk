import { championName } from "@/lib/data/champions";
import { evaluateJointFeasibility } from "@/lib/draft/joint-feasibility";
import { isGameLocked } from "@/lib/fearless/locks";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole, SeriesState } from "@/lib/types";

export type DisruptionKind = "ban" | "pick";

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
}

export interface StressResult {
  feasible: boolean;
  status: "already-impossible" | "survives-tested-actions" | "breaks-after-tested-actions" | "unknown-bounded";
  testedDisruptions: number;
  survivedDisruptions: number;
  brokenDisruptions: number;
  invalidDisruptions: number;
  skippedDisruptions: number;
  unevaluatedDisruptions: number;
  singleActionBreaks: number;
  twoActionBreaks: number;
  minimumBreakingBudget: number | null;
  breakingDisruptions: Disruption[];
  breakingDisruptionCount: number;
  storedWitnessCount: number;
  evaluatedSets: Disruption[][];
  projected: boolean;
  witness: StressWitness | null;
  repairs: StressRepair[];
  searchCoverage: string;
  bounded: boolean;
  explanation: string;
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
  const blockedPlan = game.plannedPicks.filter((id) => spent.includes(id) || game.priorityBans.includes(id) || game.opponentPicks.includes(id));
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
    bannedChampionIds: game.priorityBans,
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
    for (const championId of game.priorityBans) {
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
    if (game.priorityBans.includes(disruption.championId) || game.priorityBans.length >= 5) return null;
    if (game.opponentPicks.includes(disruption.championId)) return null;
    return {
      ...state,
      games: state.games.map((candidate) => candidate.gameIndex === game.gameIndex
        ? { ...candidate, priorityBans: [...candidate.priorityBans, disruption.championId] }
        : candidate),
    };
  }
  if (game.opponentPicks.includes(disruption.championId) || game.opponentPicks.length >= 5) return null;
  if (game.priorityBans.includes(disruption.championId)) return null;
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
      if (spent.has(championId) || game.opponentPicks.includes(championId) || game.priorityBans.includes(championId)) continue;
      if (game.priorityBans.length < 5) disruptions.push({ kind: "ban", championId, gameIndex: game.gameIndex });
    }
    for (const championId of pickIds) {
      if (spent.has(championId) || game.opponentPicks.includes(championId) || game.priorityBans.includes(championId)) continue;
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

function repairSurvives(
  original: SeriesState,
  repair: StressRepair,
  disruptions: readonly Disruption[],
  pools: { c9: RolePools; opponent: RolePools | null },
): boolean {
  const repaired = previewRepair(original, repair);
  if (!evaluatePlanFeasibility(repaired, pools).feasible) return false;
  let next: SeriesState | null = repaired;
  for (const disruption of disruptions) {
    if (!next) return false;
    const applied = applyDisruption(next, disruption);
    if (applied) {
      next = applied;
      continue;
    }
    const spent = new Set(projectedSpent(next, disruption.gameIndex));
    const game = next.games.find((candidate) => candidate.gameIndex === disruption.gameIndex);
    const alreadyUnavailable = spent.has(disruption.championId)
      || Boolean(game?.priorityBans.includes(disruption.championId))
      || Boolean(game?.opponentPicks.includes(disruption.championId));
    if (!alreadyUnavailable) return false;
  }
  return Boolean(next && evaluatePlanFeasibility(next, pools).feasible);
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
    ...game.priorityBans,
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
    };
    repair.survivesSameDisruption = repairSurvives(original, repair, disruptions, pools);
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

  return repairs.sort((a, b) => a.changedSelections - b.changedSelections || Number(b.survivesSameDisruption) - Number(a.survivesSameDisruption) || a.incomingChampionId.localeCompare(b.incomingChampionId));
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
  if (direct.some((repair) => repair.survivesSameDisruption)) return direct;

  const earlier: StressRepair[] = [];
  for (const game of broken.games) {
    if (game.gameIndex >= targetIndex || isGameLocked(broken, game.gameIndex) || game.plannedPicks.length === 0) continue;
    earlier.push(...repairsForGame(original, broken, pools, disruptions, game.gameIndex));
  }
  return [...direct, ...earlier]
    .sort((a, b) => Number(b.survivesSameDisruption) - Number(a.survivesSameDisruption) || a.changedSelections - b.changedSelections || b.gameIndex - a.gameIndex || a.incomingChampionId.localeCompare(b.incomingChampionId))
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
): StressResult {
  const projected = projectedLaterGames(state).length > 0;
  const baseline = evaluatePlanFeasibility(state, pools);
  if (!baseline.feasible) {
    return {
      feasible: false,
      status: "already-impossible",
      testedDisruptions: 0,
      survivedDisruptions: 0,
      brokenDisruptions: 0,
      invalidDisruptions: 0,
      skippedDisruptions: 0,
      unevaluatedDisruptions: 0,
      singleActionBreaks: 0,
      twoActionBreaks: 0,
      minimumBreakingBudget: 0,
      breakingDisruptions: [],
      breakingDisruptionCount: 0,
      storedWitnessCount: baseline.witness ? 1 : 0,
      evaluatedSets: [],
      projected,
      witness: baseline.witness,
      repairs: repairsFor(state, state, pools, []),
      searchCoverage: "No opponent action was required. The current plan is already infeasible.",
      bounded: false,
      explanation: baseline.witness?.explanation ?? "The current plan cannot cover the required roles.",
    };
  }

  const candidates = candidateDisruptions(state, pools);
  let tested = 0;
  let survived = 0;
  let brokenCount = 0;
  let invalid = 0;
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

  const consider = (disruptions: Disruption[]) => {
    const next = withDisruption(state, disruptions);
    if (!next) {
      invalid += 1;
      return;
    }
    tested += 1;
    evaluatedSets.push(disruptions.map((item) => ({ ...item })));
    const result = evaluatePlanFeasibility(next, pools);
    if (result.feasible) {
      survived += 1;
      return;
    }
    brokenCount += 1;
    if (disruptions.length === 1) {
      singleActionBreaks += 1;
      budgetOneBreaks.push({ disruptions, witness: result.witness, broken: next });
    } else {
      twoActionBreaks += 1;
    }
    if (result.witness && storedWitnesses.length < 6) storedWitnesses.push(result.witness);
    if (breaking.length === 0 || disruptions.length < breaking.length) {
      breaking = disruptions;
      witness = result.witness;
      brokenState = next;
    }
  };

  let bounded = false;
  if (budget >= 1) {
    for (const disruption of candidates) consider([disruption]);
  }
  if (budget >= 2) {
    const pairLimit = 6000;
    let pairs = 0;
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        pairs += 1;
        if (pairs > pairLimit) {
          bounded = true;
          unevaluated += (candidates.length * (candidates.length - 1)) / 2 - (pairs - 1);
          break;
        }
        const forward = [candidates[i], candidates[j]];
        const reverse = [candidates[j], candidates[i]];
        const forwardNext = withDisruption(state, forward);
        const reverseNext = withDisruption(state, reverse);
        const forwardKey = !forwardNext ? "invalid" : evaluatePlanFeasibility(forwardNext, pools).feasible ? "survive" : "break";
        const reverseKey = !reverseNext ? "invalid" : evaluatePlanFeasibility(reverseNext, pools).feasible ? "survive" : "break";
        if (forwardKey === "invalid" && reverseKey === "invalid") {
          skipped += 1;
          continue;
        }
        if (forwardKey !== "invalid" && reverseKey !== "invalid" && forwardKey === reverseKey) {
          consider(forward);
          continue;
        }
        if (forwardKey !== "invalid") consider(forward);
        else skipped += 1;
        if (reverseKey !== "invalid") consider(reverse);
        else skipped += 1;
      }
      if (bounded) break;
    }
  }

  if (tested !== survived + brokenCount) {
    throw new Error(`Stress accounting drifted: evaluated ${tested}, survived ${survived}, broken ${brokenCount}.`);
  }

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
      skippedDisruptions: skipped,
      unevaluatedDisruptions: unevaluated,
      singleActionBreaks: 0,
      twoActionBreaks: 0,
      minimumBreakingBudget: null,
      breakingDisruptions: [],
      breakingDisruptionCount: 0,
      storedWitnessCount: 0,
      evaluatedSets,
      projected,
      witness: null,
      repairs: [],
      searchCoverage: bounded
        ? `Search stopped after ${tested} opponent action sets. ${unevaluated} pair candidates were not evaluated. This bounded result is not a proven global survival claim. Survival remains a scenario count, not a win probability.`
        : `Tested ${tested} legal opponent action set${tested === 1 ? "" : "s"} within budget ${budget}. Survival is a scenario count, not a win probability.`,
      bounded,
      explanation: tested === 0
        ? budget === 0
          ? "The current plan was checked with no extra opponent interference. No opponent actions were tested."
          : listsFull
            ? `Game ${open?.gameIndex} lists are full. Lock that game to test later reserved plans. No later unlocked game can receive an opponent action yet.`
            : "No legal opponent action was available to test."
        : bounded
          ? `No breaking disruption was found in the bounded search of ${tested} action sets.`
          : `The plan survived all ${tested} tested disruptions within budget ${budget}.`,
    };
  }

  let repairs = brokenState ? repairsFor(state, brokenState, pools, breaking) : [];
  if (budgetOneBreaks.length > 0) {
    const ranked = budgetOneBreaks
      .map((item) => ({
        ...item,
        repairs: repairsFor(state, item.broken, pools, item.disruptions),
      }))
      .sort((a, b) => {
        const aRepair = a.repairs.some((repair) => repair.survivesSameDisruption) ? 0 : 1;
        const bRepair = b.repairs.some((repair) => repair.survivesSameDisruption) ? 0 : 1;
        return aRepair - bRepair || a.disruptions[0].championId.localeCompare(b.disruptions[0].championId);
      });
    const chosen = ranked[0];
    breaking = chosen.disruptions;
    witness = chosen.witness;
    brokenState = chosen.broken;
    repairs = chosen.repairs;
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
    skippedDisruptions: skipped,
    unevaluatedDisruptions: unevaluated,
    singleActionBreaks,
    twoActionBreaks,
    minimumBreakingBudget: breaking.length,
    breakingDisruptions: breaking,
    breakingDisruptionCount: brokenCount,
    storedWitnessCount: storedWitnesses.length,
    evaluatedSets,
    projected,
    witness: breakingWitness,
    repairs,
    searchCoverage: `Searched ${tested} legal opponent bans and picks against the configured pools, budget ${budget}. ${survived} survived. ${brokenCount} tested action set${brokenCount === 1 ? "" : "s"} broke the plan (${singleActionBreaks} single-action, ${twoActionBreaks} two-action). ${storedWitnesses.length} representative witness${storedWitnesses.length === 1 ? "" : "es"} stored. This is a scenario count, not a win probability.${projectionNote}${bounded ? " The pair search stopped at its bound, so this is not a proven smallest global break." : ""}`,
    bounded,
    explanation: `The plan is feasible now. If the opponent uses ${names}, ${witnessText}`,
  };
}

export interface MatchedDisruptionComparison {
  matchedTested: number;
  matchedSurvived: number;
  matchedBroken: number;
  noLongerLegal: number;
  repairedSearchTested: number;
  repairedSearchBroken: number;
  newlyLegalOrIllegal: boolean;
}

/** Re-score the original tested sets on a repaired plan before comparing search totals. */
export function compareMatchedDisruptions(
  repaired: SeriesState,
  originalSets: readonly (readonly Disruption[])[],
  pools: { c9: RolePools; opponent: RolePools | null },
  repairedSearch: Pick<StressResult, "testedDisruptions" | "breakingDisruptionCount">,
): MatchedDisruptionComparison {
  let matchedTested = 0;
  let matchedSurvived = 0;
  let matchedBroken = 0;
  let noLongerLegal = 0;
  for (const disruptions of originalSets) {
    const next = withDisruption(repaired, disruptions);
    if (!next) {
      noLongerLegal += 1;
      continue;
    }
    matchedTested += 1;
    if (evaluatePlanFeasibility(next, pools).feasible) matchedSurvived += 1;
    else matchedBroken += 1;
  }
  return {
    matchedTested,
    matchedSurvived,
    matchedBroken,
    noLongerLegal,
    repairedSearchTested: repairedSearch.testedDisruptions,
    repairedSearchBroken: repairedSearch.breakingDisruptionCount,
    newlyLegalOrIllegal: noLongerLegal > 0 || repairedSearch.testedDisruptions !== originalSets.length,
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
