import type { BanWatchlist } from "@/lib/analytics/ban-watchlist";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { applyDisruptionForPreview, classifyDisruption, stressTestPlan, type Disruption } from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";

export interface ExposureItem {
  championId: string;
  /** "fatal": this ban alone breaks the plan. "conditional": it only matters with a further action. */
  kind: "fatal" | "conditional" | "off-pool";
  impact: number;
  followUpBreaks: number;
  followUpTested: number;
}

export interface Exposure {
  /** Sum of watch weight × impact. Null means unknown, never zero. */
  score: number | null;
  items: ExposureItem[];
}

/**
 * Heuristic consequence of the watched opponent bans on one plan. A ban that
 * alone breaks the plan has impact 1. Otherwise its impact is the share of
 * legal follow-up actions that would then break it.
 */
export function computeExposure(
  state: SeriesState,
  pools: { c9: RolePools; opponent: RolePools | null },
  targetGameIndex: 1 | 2 | 3 | 4 | 5,
  watchlist: BanWatchlist,
): Exposure {
  if (watchlist.status !== "ready") return { score: null, items: [] };
  const ours = new Set(COMPETITIVE_ROLES.flatMap((role) => [...pools.c9[role]]));
  const items: ExposureItem[] = [];
  let score = 0;
  for (const entry of watchlist.entries) {
    const ban: Disruption = { kind: "ban", championId: entry.championId, gameIndex: targetGameIndex };
    const none = { championId: entry.championId, impact: 0, followUpBreaks: 0, followUpTested: 0 };
    if (!ours.has(entry.championId)) {
      items.push({ ...none, kind: "off-pool" });
      continue;
    }
    const outcome = classifyDisruption(state, [ban], pools).outcome;
    const banned = applyDisruptionForPreview(state, ban);
    if (!banned || outcome === "invalid-disruption") continue;
    if (outcome === "valid-breaks-c9") {
      items.push({ ...none, kind: "fatal", impact: 1 });
      score += entry.weight;
      continue;
    }
    const next = outcome === "valid-survives" ? stressTestPlan(banned, pools, 1, { suggestRepairs: false }) : null;
    const tested = next?.testedDisruptions ?? 0;
    const broken = next?.breakingDisruptionCount ?? 0;
    const impact = tested > 0 ? broken / tested : 0;
    items.push({ ...none, kind: "conditional", impact, followUpBreaks: broken, followUpTested: tested });
    score += entry.weight * impact;
  }
  return { score, items };
}
