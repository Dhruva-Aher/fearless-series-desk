import type { BanTendencyRow } from "@/lib/analytics/ban-watchlist";
import { withFeasibilityMemo } from "@/lib/draft/joint-feasibility";
import { decidePreparation, type Decision } from "@/lib/coaching/preparation";
import type { ReadinessRecord } from "@/lib/coaching/readiness";
import { rankRepairs, type RankedRepair } from "@/lib/strategy/rank-repairs";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";

export interface CounterfactualWorkerRequest {
  requestId: number;
  state: SeriesState;
  /** The coach's full pools; readiness is applied here. */
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  tendencies?: { topBans: readonly BanTendencyRow[] };
  readiness?: ReadinessRecord;
}

export interface CounterfactualWorkerResponse {
  requestId: number;
  repairs: RankedRepair[];
  decision: Decision | null;
}

export function searchRepairs({
  requestId,
  state,
  pools,
  budget,
  tendencies,
  readiness = {},
}: CounterfactualWorkerRequest): CounterfactualWorkerResponse {
  return withFeasibilityMemo(() => {
    const repairs = rankRepairs(state, pools, budget, tendencies);
    const decision = decidePreparation(state, pools, readiness, budget, repairs.map((r) => r.edit));
    return { requestId, repairs, decision };
  });
}
