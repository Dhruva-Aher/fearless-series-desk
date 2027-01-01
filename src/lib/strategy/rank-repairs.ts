import { gameBans } from "@/lib/fearless/bans";
import { opponentBanWatchlist, type BanTendencyRow } from "@/lib/analytics/ban-watchlist";
import { computeMaxUncoveredRoleDeficit } from "@/lib/analytics/stress-utility-eval";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { setRepair, type RepairEdit } from "@/lib/strategy/apply-repair";
import { computeExposure } from "@/lib/strategy/exposure";
import { paretoFrontier, type MultiObjectiveCandidate } from "@/lib/strategy/pareto";
import { compareMatchedDisruptions, discoverEarlierGameCounterfactuals, stressTestPlan } from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";

export interface RankedRepair extends MultiObjectiveCandidate {
  edit: RepairEdit;
  beforeBroken: number;
  predictedExposure: number | null;
}

/** Total order: unknown exposure sorts after every known score. */
export function compareRepairs(a: RankedRepair, b: RankedRepair): number {
  const ea = a.predictedExposure ?? Number.POSITIVE_INFINITY;
  const eb = b.predictedExposure ?? Number.POSITIVE_INFINITY;
  return a.breakingScenarios - b.breakingScenarios
    || a.worstCaseUncoveredRoles - b.worstCaseUncoveredRoles
    || (ea === eb ? 0 : ea < eb ? -1 : 1)
    || b.remainingFlexibility - a.remainingFlexibility
    || a.id.localeCompare(b.id);
}

/** The first game that is not locked; independent of which tab is open. */
export function openTargetGame(state: SeriesState): 1 | 2 | 3 | 4 | 5 {
  return state.games.find((g) => !(state.lockedGames ?? []).includes(g.gameIndex))?.gameIndex ?? 5;
}

/**
 * Score every legal earlier-game substitution, then keep the Pareto set in
 * ranked order. Display limits are applied by the caller, after ranking.
 * `state` must hold the original locked picks.
 */
export function rankRepairs(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2,
  tendencies?: { topBans: readonly BanTendencyRow[] },
): RankedRepair[] {
  const target = openTargetGame(state);
  const count = (s: SeriesState) => stressTestPlan(s, pools, budget, { suggestRepairs: false });
  const current = count(state);
  const ranked: RankedRepair[] = [];
  for (const swap of discoverEarlierGameCounterfactuals(state, pools, budget, Number.MAX_SAFE_INTEGER)) {
    const edit: RepairEdit = {
      gameIndex: swap.gameIndex,
      outgoingChampionId: swap.outgoingChampionId,
      incomingChampionId: swap.incomingChampionId,
    };
    if (setRepair(state, state, edit, pools).problems.length > 0) continue;
    // Fewer breaking responses is not enough: more of today's responses must be
    // covered, not merely made impossible for the opponent.
    const after = count(swap.state);
    const matched = compareMatchedDisruptions(swap.state, current.evaluatedSets, pools, after);
    if (matched.matchedSurvived <= current.survivedDisruptions) continue;
    const spent = new Set(
      swap.state.games.filter((g) => g.gameIndex < target).flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]),
    );
    const game = swap.state.games.find((g) => g.gameIndex === target);
    const unspent = new Set(COMPETITIVE_ROLES.flatMap((role) => pools.c9[role].filter((id) => !spent.has(id))));
    ranked.push({
      id: `g${edit.gameIndex}-${edit.outgoingChampionId}-${edit.incomingChampionId}`,
      edit,
      beforeBroken: swap.beforeBroken,
      breakingScenarios: swap.afterBroken,
      changedSelections: 1,
      worstCaseUncoveredRoles: computeMaxUncoveredRoleDeficit(
        pools.c9,
        spent,
        target,
        after.breakingSets,
        game ? gameBans(game) : [],
        game?.opponentPicks ?? [],
      ),
      // Distinct champions: a flex pick counts once however many roles it fills.
      remainingFlexibility: unspent.size,
      predictedExposure: computeExposure(
        swap.state,
        pools,
        target,
        opponentBanWatchlist(swap.state, target, tendencies),
      ).score,
    });
  }
  return paretoFrontier(ranked).sort(compareRepairs);
}
