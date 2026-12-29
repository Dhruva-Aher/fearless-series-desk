import { discoverEarlierGameCounterfactuals, type CounterfactualSwap } from "@/lib/strategy/stress";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";

export interface CounterfactualWorkerRequest {
  requestId: number;
  state: SeriesState;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  maxResults: number;
}

export interface CounterfactualWorkerResponse {
  requestId: number;
  swaps: CounterfactualSwap[];
}

self.addEventListener("message", (event: MessageEvent<CounterfactualWorkerRequest>) => {
  const { requestId, state, pools, budget, maxResults } = event.data;
  const swaps = discoverEarlierGameCounterfactuals(state, pools, budget, maxResults);
  const response: CounterfactualWorkerResponse = { requestId, swaps };
  self.postMessage(response);
});
