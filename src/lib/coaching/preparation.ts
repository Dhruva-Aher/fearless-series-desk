import { gameBans } from "@/lib/fearless/bans";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { setRepair, type RepairEdit } from "@/lib/strategy/apply-repair";
import { openTargetGame } from "@/lib/strategy/rank-repairs";
import {
  classifyDisruption,
  disruptionSetKey,
  evaluatePlanFeasibility,
  stressTestPlan,
  type Disruption,
} from "@/lib/strategy/stress";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
import { effectivePools, readinessKey, type ReadinessRecord } from "./readiness";

/** Practice commitments are searched exactly up to this size. */
export const MAX_PREPARED = 2;
/** Beyond this many "needs practice" answers, only the first ones are searched. */
export const MAX_PRACTICE_CANDIDATES = 8;

export interface ChampionRole {
  key: string;
  championId: string;
  role: CompetitiveRole;
}

export type Outcome = "covered" | "breaks" | "void";
export type OptionKind = "keep" | "swap" | "practice" | "practice-swap";

export interface PlanOption {
  kind: OptionKind;
  edit: RepairEdit | null;
  prepared: ChampionRole[];
  /** False when the planned games cannot be fielded at all. */
  fieldable: boolean;
  /** One entry per response in Decision.universe, in order. */
  outcomes: Outcome[];
  covered: number;
  breaking: number;
  /** The opponent can no longer legally make this response. Not a cover. */
  void: number;
  /** Responses that only become legal after the change, and that break it. */
  introduced: Disruption[][];
}

/**
 * Champions the plan already had in earlier games and `state` still has there.
 * A champion that `state` swaps in or out is not among them.
 */
export function establishedPicks(original: SeriesState, state: SeriesState): Set<string> {
  const target = openTargetGame(original);
  return new Set(
    original.games
      .filter((game) => game.gameIndex < target)
      .flatMap((game) => {
        const now = state.games.find((g) => g.gameIndex === game.gameIndex)?.plannedPicks ?? [];
        return game.plannedPicks.filter((id) => now.includes(id));
      }),
  );
}

export interface Decision {
  /** The opponent responses to the current plan. Every option is scored on these. */
  universe: Disruption[][];
  keep: PlanOption;
  /** Best option of each kind that does strictly better than keeping the plan. */
  alternatives: PlanOption[];
  best: PlanOption;
  /** Every substitution that covers more without any new practice. */
  readySwaps: RepairEdit[];
  /** Unanswered champion-roles whose loss would make the best option worse. */
  unconfirmed: ChampionRole[];
  /** "Needs practice" answers left out of the search by the cap. */
  skippedPractice: number;
}

export function championRoles(pools: RolePools): ChampionRole[] {
  return COMPETITIVE_ROLES.flatMap((role) =>
    pools[role].map((championId) => ({ key: readinessKey(championId, role), championId, role })),
  );
}

function subsets<T>(items: readonly T[]): T[][] {
  const out: T[][] = [[]];
  items.forEach((first, i) => {
    out.push([first]);
    items.slice(i + 1).forEach((second) => out.push([first, second]));
  });
  return out.sort((a, b) => a.length - b.length);
}

/** Every one-champion substitution in a game before the one being protected. */
function earlierEdits(state: SeriesState, pools: RolePools): RepairEdit[] {
  const target = openTargetGame(state);
  const picked = new Set(state.games.flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]));
  const incoming = [...new Set(championRoles(pools).map((c) => c.championId))].sort();
  return state.games
    .filter((game) => game.gameIndex < target)
    .flatMap((game) => {
      const banned = new Set(gameBans(game));
      return game.plannedPicks.flatMap((outgoingChampionId) =>
        incoming
          .filter((id) => !picked.has(id) && !banned.has(id))
          .map((incomingChampionId) => ({ gameIndex: game.gameIndex, outgoingChampionId, incomingChampionId })),
      );
    });
}

function score(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  universe: readonly Disruption[][],
  newlyPossible: readonly Disruption[][],
): Pick<PlanOption, "fieldable" | "outcomes" | "covered" | "breaking" | "void" | "introduced"> {
  const fieldable = evaluatePlanFeasibility(state, pools).feasible;
  const outcomes = universe.map((disruptions): Outcome => {
    const { outcome } = classifyDisruption(state, disruptions, pools);
    if (outcome === "invalid-disruption" || outcome === "opponent-infeasible") return "void";
    return fieldable && outcome === "valid-survives" ? "covered" : "breaks";
  });
  const count = (wanted: Outcome) => outcomes.filter((o) => o === wanted).length;
  const introduced = newlyPossible.filter((disruptions) => classifyDisruption(state, disruptions, pools).outcome === "valid-breaks-c9");
  return { fieldable, outcomes, covered: count("covered"), breaking: count("breaks"), void: count("void"), introduced };
}

/** Every response that breaks an option, old or newly possible. */
export const exposure = (option: Pick<PlanOption, "breaking" | "introduced">) => option.breaking + option.introduced.length;

/** Fieldable first, then fewest breaking responses, least practice, fewest edits. */
function compareOptions(a: PlanOption, b: PlanOption): number {
  return Number(b.fieldable) - Number(a.fieldable)
    || exposure(a) - exposure(b)
    || a.prepared.length - b.prepared.length
    || Number(a.edit !== null) - Number(b.edit !== null);
}

/**
 * The smallest change to preparation that protects the next open game.
 * `original` holds the current plan; `configured` holds the coach's full pools.
 * `preferred` breaks ties between otherwise equal substitutions.
 */
export function decidePreparation(
  original: SeriesState,
  configured: { c9: RolePools; opponent: RolePools | null },
  record: ReadinessRecord,
  budget: 0 | 1 | 2,
  preferred: readonly RepairEdit[] = [],
): Decision | null {
  const universe = stressTestPlan(original, configured, budget, { suggestRepairs: false }).evaluatedSets;
  if (universe.length === 0) return null;

  const practice = championRoles(configured.c9).filter((c) => record[c.key] === "practice");
  const candidates = practice.slice(0, MAX_PRACTICE_CANDIDATES);
  const editKey = (edit: RepairEdit) => `${edit.gameIndex}:${edit.outgoingChampionId}:${edit.incomingChampionId}`;
  const rank = new Map(preferred.map((edit, i) => [editKey(edit), i]));
  const order = (edit: RepairEdit) => rank.get(editKey(edit)) ?? rank.size;

  const edits: { edit: RepairEdit | null; state: SeriesState }[] = [{ edit: null, state: original }];
  for (const edit of earlierEdits(original, configured.c9).sort((a, b) => order(a) - order(b))) {
    const result = setRepair(original, original, edit, configured);
    if (result.problems.length === 0) edits.push({ edit, state: result.state });
  }

  // The opponent's options depend on the draft, not on readiness.
  const known = new Set(universe.map((set) => disruptionSetKey(set)));
  const newlyPossible = edits.map(({ edit, state }) =>
    edit ? stressTestPlan(state, configured, budget, { suggestRepairs: false }).evaluatedSets.filter((set) => !known.has(disruptionSetKey(set))) : [],
  );

  const options: PlanOption[] = [];
  for (const prepared of subsets(candidates)) {
    const keys = new Set(prepared.map((c) => c.key));
    for (const [index, { edit, state }] of edits.entries()) {
      const pools = {
        c9: effectivePools(configured.c9, record, keys, establishedPicks(original, state)),
        opponent: configured.opponent,
      };
      const kind: OptionKind = prepared.length
        ? edit ? "practice-swap" : "practice"
        : edit ? "swap" : "keep";
      const result = score(state, pools, universe, newlyPossible[index]);
      if (kind !== "keep" && !result.fieldable) continue;
      options.push({ kind, edit, prepared, ...result });
    }
  }

  const keep = options.find((o) => o.kind === "keep")!;
  // Stable sort: `preferred` order settles what compareOptions leaves equal.
  // Better means more responses covered, not just fewer left to count: a change
  // that only makes an opponent action impossible does not qualify.
  const better = options
    .filter((o) => o.fieldable && (!keep.fieldable || (o.covered > keep.covered && exposure(o) < exposure(keep))))
    .sort(compareOptions);
  const alternatives = (["swap", "practice", "practice-swap"] as const).flatMap((kind) => {
    const found = better.find((o) => o.kind === kind);
    if (!found) return [];
    // A combination is only worth showing if neither half already does as well.
    if (kind === "practice-swap") {
      const simpler = better.find((o) => o.kind !== kind && exposure(o) <= exposure(found));
      if (simpler) return [];
    }
    return [found];
  });
  const best = better[0] ?? keep;

  const bestState = best.edit ? setRepair(original, original, best.edit, configured).state : original;
  const preparedKeys = new Set(best.prepared.map((c) => c.key));
  const bestIndex = edits.findIndex(({ edit }) => (edit ? editKey(edit) : "") === (best.edit ? editKey(best.edit) : ""));
  const established = establishedPicks(original, bestState);
  const bestPools = effectivePools(configured.c9, record, preparedKeys, established);
  const unconfirmed = !best.fieldable ? [] : championRoles(bestPools).filter((c) => {
    if (record[c.key] || established.has(c.championId)) return false;
    const without = effectivePools(configured.c9, { ...record, [c.key]: "unplayable" }, preparedKeys, established);
    const result = score(bestState, { c9: without, opponent: configured.opponent }, universe, newlyPossible[bestIndex]);
    return !result.fieldable || exposure(result) > exposure(best);
  });

  const readySwaps = better.flatMap((o) => (o.kind === "swap" && o.edit ? [o.edit] : []));
  return { universe, keep, alternatives, best, readySwaps, unconfirmed, skippedPractice: practice.length - candidates.length };
}
