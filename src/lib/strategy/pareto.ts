export interface MultiObjectiveCandidate {
  id: string;
  /** Minimize: breaking scenarios remaining after swap. */
  breakingScenarios: number;
  /** Minimize: number of edits required. */
  changedSelections: number;
  /** Minimize: worst-case uncovered role deficit across breaking scenarios. */
  worstCaseUncoveredRoles: number;
  /** Maximize: remaining live role-option count. */
  remainingFlexibility: number;
}

/**
 * Returns true iff `a` Pareto-dominates `b`:
 * at least as good on every objective and strictly better on at least one.
 */
export function paretoDominates(a: MultiObjectiveCandidate, b: MultiObjectiveCandidate): boolean {
  const noWorse =
    a.breakingScenarios <= b.breakingScenarios
    && a.changedSelections <= b.changedSelections
    && a.worstCaseUncoveredRoles <= b.worstCaseUncoveredRoles
    && a.remainingFlexibility >= b.remainingFlexibility;
  const strictlyBetter =
    a.breakingScenarios < b.breakingScenarios
    || a.changedSelections < b.changedSelections
    || a.worstCaseUncoveredRoles < b.worstCaseUncoveredRoles
    || a.remainingFlexibility > b.remainingFlexibility;
  return noWorse && strictlyBetter;
}

/** Filter a set of counterfactual alternatives down to its Pareto-efficient frontier. */
export function paretoFrontier<T extends MultiObjectiveCandidate>(candidates: readonly T[]): T[] {
  return candidates.filter(
    (candidate, idx) =>
      !candidates.some((other, otherIdx) => otherIdx !== idx && paretoDominates(other, candidate)),
  );
}
