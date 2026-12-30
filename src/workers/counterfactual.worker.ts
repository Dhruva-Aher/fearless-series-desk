import type { BanTendencyRow } from "@/lib/analytics/ban-watchlist";
import { rankRepairs, type RankedRepair } from "@/lib/strategy/rank-repairs";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";

export interface CounterfactualWorkerRequest {
  requestId: number;
  state: SeriesState;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  tendencies?: { topBans: readonly BanTendencyRow[] };
}

export interface CounterfactualWorkerResponse {
  requestId: number;
  repairs: RankedRepair[];
}

self.addEventListener("message", (event: MessageEvent<CounterfactualWorkerRequest>) => {
  const { requestId, state, pools, budget, tendencies } = event.data;
  const response: CounterfactualWorkerResponse = {
    requestId,
    repairs: rankRepairs(state, pools, budget, tendencies),
  };
  self.postMessage(response);
});
