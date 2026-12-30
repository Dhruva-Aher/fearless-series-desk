import { championName } from "@/lib/data/champions";
import { validateGamePlan, withDerivedSpent } from "@/lib/fearless/locks";
import { evaluatePlanFeasibility } from "@/lib/strategy/stress";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";

/** One earlier-game substitution, expressed against the immutable baseline. */
export interface RepairEdit {
  gameIndex: 1 | 2 | 3 | 4 | 5;
  outgoingChampionId: string;
  incomingChampionId: string;
}

export interface RepairResult {
  /** Current draft with only the baseline-locked games' picks rewritten. */
  state: SeriesState;
  /** Empty when the resulting series is legal. */
  problems: string[];
}

export function sameRepair(a: RepairEdit | null, b: RepairEdit | null): boolean {
  if (!a || !b) return a === b;
  return a.gameIndex === b.gameIndex
    && a.outgoingChampionId === b.outgoingChampionId
    && a.incomingChampionId === b.incomingChampionId;
}

/** The substitution currently applied to a baseline-locked game, if any. */
export function appliedRepair(current: SeriesState, baseline: SeriesState): RepairEdit | null {
  for (const base of baseline.games) {
    if (!(baseline.lockedGames ?? []).includes(base.gameIndex)) continue;
    const now = current.games.find((g) => g.gameIndex === base.gameIndex)?.plannedPicks ?? [];
    const outgoing = base.plannedPicks.find((id) => !now.includes(id));
    const incoming = now.find((id) => !base.plannedPicks.includes(id));
    if (outgoing && incoming) {
      return { gameIndex: base.gameIndex, outgoingChampionId: outgoing, incomingChampionId: incoming };
    }
  }
  return null;
}

function legalityProblems(state: SeriesState): string[] {
  const problems: string[] = [];
  const spentEarlier = new Set<string>();
  for (const game of state.games) {
    for (const issue of validateGamePlan(state, game.gameIndex)) {
      if (issue.kind !== "incomplete") problems.push(`Game ${game.gameIndex}: ${issue.message}`);
    }
    for (const id of game.opponentBans ?? []) {
      if (spentEarlier.has(id)) {
        problems.push(`Game ${game.gameIndex}: ${championName(id)} is recorded as banned but was picked earlier.`);
      }
    }
    for (const id of [...game.plannedPicks, ...game.opponentPicks]) spentEarlier.add(id);
  }
  return problems;
}

/**
 * Rewrite only the baseline-locked games' C9 picks (baseline picks, plus `edit`
 * when given) and keep every other part of the current draft. `edit === null`
 * restores the original picks. The baseline is never mutated.
 */
export function setRepair(
  current: SeriesState,
  baseline: SeriesState,
  edit: RepairEdit | null,
  pools?: { c9: RolePools; opponent: RolePools | null },
): RepairResult {
  const state = withDerivedSpent({
    ...current,
    games: current.games.map((game) => {
      if (!(baseline.lockedGames ?? []).includes(game.gameIndex)) return game;
      const base = baseline.games.find((g) => g.gameIndex === game.gameIndex);
      if (!base) return game;
      const picks = edit && edit.gameIndex === game.gameIndex
        ? base.plannedPicks.map((id) => (id === edit.outgoingChampionId ? edit.incomingChampionId : id))
        : [...base.plannedPicks];
      return { ...game, plannedPicks: picks };
    }),
  });
  const known = new Set(legalityProblems(current));
  const problems = legalityProblems(state).filter((p) => !known.has(p));
  if (problems.length === 0 && pools && evaluatePlanFeasibility(current, pools).feasible) {
    const after = evaluatePlanFeasibility(state, pools);
    if (!after.feasible) problems.push(after.witness?.explanation ?? "The resulting plan cannot cover five roles.");
  }
  return { state, problems };
}
