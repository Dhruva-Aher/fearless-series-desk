"use client";

import { useMemo, useState } from "react";
import { championName } from "@/lib/data/champions";
import {
  applyReserveResilienceSwap,
  RESERVE_RESILIENCE_ORIGINAL_ID,
  RESERVE_RESILIENCE_REPAIR_ID,
} from "@/lib/data/demo-plan";
import type { RolePools } from "@/lib/scenario/feasibility";
import {
  compareMatchedDisruptions,
  discoverEarlierGameCounterfactuals,
  disruptionSetKey,
  stressTestPlan,
  type CounterfactualSwap,
} from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";
import { ChampionMark } from "./ChampionMark";

type TendencyRow = { championId: string; count: number; sampleSize: number };

export function ResilienceComparisonCard({
  state,
  pools,
  budget,
  opponentName,
  opponentTendencies,
  onApply,
  onReset,
}: {
  state: SeriesState;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  opponentName: string;
  opponentTendencies?: { topBans: TendencyRow[]; topPicks: TendencyRow[] };
  onApply: (next: SeriesState) => void;
  onReset: () => void;
}) {
  const g1 = state.games.find((g) => g.gameIndex === 1);
  const currentG1Support = g1?.plannedPicks.includes(RESERVE_RESILIENCE_REPAIR_ID)
    ? RESERVE_RESILIENCE_REPAIR_ID
    : RESERVE_RESILIENCE_ORIGINAL_ID;
  const isRepaired = currentG1Support === RESERVE_RESILIENCE_REPAIR_ID;

  const [discoveredCache, setDiscoveredCache] = useState<{ key: string; swaps: CounterfactualSwap[] } | null>(null);
  const searchKey = `${state.games.map((g) => `${g.gameIndex}:${g.plannedPicks.join(",")}`).join("|")}:b${budget}`;
  const discovered = discoveredCache?.key === searchKey ? discoveredCache.swaps : null;

  const analysis = useMemo(() => {
    const beforeState = applyReserveResilienceSwap(state, RESERVE_RESILIENCE_ORIGINAL_ID);
    const afterState = applyReserveResilienceSwap(state, RESERVE_RESILIENCE_REPAIR_ID);
    const before = stressTestPlan(beforeState, pools, budget);
    const after = stressTestPlan(afterState, pools, budget);
    const matched = compareMatchedDisruptions(afterState, before.evaluatedSets, pools, after);
    const afterKeys = new Set(after.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const beforeKeys = new Set(before.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const removed = before.breakingSets.filter((s) => !afterKeys.has(disruptionSetKey(s.disruptions)));
    const added = after.breakingSets.filter((s) => !beforeKeys.has(disruptionSetKey(s.disruptions)));
    return { beforeState, afterState, before, after, matched, removed, added };
  }, [state, pools, budget]);

  const topDiscovered = discovered?.[0] ?? null;

  const beforeThreatSets = analysis.before.breakingSets.map((s) => {
    const key = disruptionSetKey(s.disruptions);
    const items = s.disruptions.map((d) => {
      const rows = d.kind === "ban" ? opponentTendencies?.topBans : opponentTendencies?.topPicks;
      const hit = rows?.find((r) => r.championId === d.championId);
      return {
        championId: d.championId,
        label: `${d.kind} ${championName(d.championId)}`,
        evidence: hit ? `${opponentName} ${d.kind} ${hit.count}/${hit.sampleSize}` : "No snapshot entry",
      };
    });
    return {
      key,
      championId: items[0]?.championId ?? "",
      label: items.map((i) => i.label).join(" + "),
      hasEvidence: items.some((i) => i.evidence !== "No snapshot entry"),
      evidence: items.map((i) => i.evidence).join(" · "),
    };
  });
  const matchedThreatsCount = beforeThreatSets.filter((t) => t.hasEvidence).length;

  return (
    <section
      className="desk-decision border border-cyan/40 bg-surface-raised px-4 py-3"
      aria-label="Resilience-improving coaching comparison"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="eyebrow text-cyan-ink">
            Coach-configured flex exercise · Hypothetical pools · Not historical GRID rosters
          </p>
          <h2 className="mt-0.5 text-base font-semibold text-ink">
            Earlier-game counterfactual: reserve {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} in Game 1 (original locked plan stays immutable)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Verified against identical role pools, opponent pool, locked opponent picks, and budget ({budget}).
            {discovered === null
              ? " Click “Run counterfactual search” to discover earlier-game swaps on demand without blocking render."
              : topDiscovered
                ? ` Discovered ${discovered.length} beneficial earlier-game swap${discovered.length === 1 ? "" : "s"} (budget-${budget}; top: G${topDiscovered.gameIndex} ${championName(topDiscovered.outgoingChampionId)} → ${championName(topDiscovered.incomingChampionId)}, ${topDiscovered.beforeBroken} → ${topDiscovered.afterBroken}).`
                : ` No automatic single-pick swap reduced vulnerabilities under budget-${budget}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
            onClick={() => {
              const swaps = discoverEarlierGameCounterfactuals(analysis.beforeState, pools, budget, 5);
              setDiscoveredCache({ key: searchKey, swaps });
            }}
          >
            Run counterfactual search (b={budget})
          </button>
          <button
            type="button"
            className="touch-target bg-cyan px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
            disabled={!topDiscovered && isRepaired}
            onClick={() => onApply(topDiscovered ? topDiscovered.state : analysis.afterState)}
          >
            {topDiscovered
              ? `Apply G${topDiscovered.gameIndex} ${championName(topDiscovered.outgoingChampionId)} → ${championName(topDiscovered.incomingChampionId)}`
              : isRepaired
                ? "Repair applied (G1 Milio)"
                : "Apply G1 Karma → Milio"}
          </button>
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
            disabled={!isRepaired}
            onClick={() => onApply(analysis.beforeState)}
          >
            Restore G1 Karma
          </button>
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
            onClick={onReset}
          >
            Reset
          </button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className={`border px-3 py-2 ${!isRepaired ? "border-cyan" : "border-line"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChampionMark championId={RESERVE_RESILIENCE_ORIGINAL_ID} size="md" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Before · G1 Karma</p>
                <p className="text-sm font-semibold text-ink">
                  {analysis.before.breakingDisruptionCount} breaking / {analysis.before.testedDisruptions} valid sets
                </p>
              </div>
            </div>
            <span className="border border-line-strong px-2 py-0.5 text-xs font-semibold text-ink">
              {analysis.before.survivedDisruptions} survived
            </span>
          </div>
          {beforeThreatSets.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {beforeThreatSets.slice(0, 6).map((t) => (
                <span key={t.key} className="inline-flex items-center gap-1 border border-line px-1.5 py-0.5 text-xs text-ink">
                  <ChampionMark championId={t.championId} size="sm" />
                  <span>{t.label}</span>
                  <span className={!t.hasEvidence ? "text-muted" : "font-semibold text-cyan-ink"}>
                    ({t.evidence})
                  </span>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className={`border px-3 py-2 ${isRepaired ? "border-cyan" : "border-line"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChampionMark championId={RESERVE_RESILIENCE_REPAIR_ID} size="md" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">After · G1 Milio</p>
                <p className="text-sm font-semibold text-ink">
                  {analysis.after.breakingDisruptionCount} breaking / {analysis.after.testedDisruptions} valid sets
                </p>
              </div>
            </div>
            <span className="border border-cyan bg-cyan/10 px-2 py-0.5 text-xs font-semibold text-cyan-ink">
              {analysis.after.survivedDisruptions} survived
            </span>
          </div>
          <p className="mt-2 text-xs text-ink">
            <span className="font-semibold">Why it works:</span> keeping {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} unspent leaves a multi-role backup entering Game 5, neutralizing {analysis.removed.length} threat{analysis.removed.length === 1 ? "" : "s"}
            {analysis.added.length > 0 ? ` while exposing ${analysis.added.length} new threat${analysis.added.length === 1 ? "" : "s"}` : " with 0 newly exposed threats"}
            {` (matched survival: ${analysis.matched.matchedSurvived}/${analysis.matched.matchedTested}`}{analysis.matched.noLongerLegal > 0 ? `; ${analysis.matched.noLongerLegal} invalidated` : ""}).
          </p>
        </div>
      </div>

      <p className="mt-2 text-xs text-muted">
        Historical evidence ({opponentName}): {matchedThreatsCount} of {beforeThreatSets.length} Game 5 breaking scenario{beforeThreatSets.length === 1 ? "" : "s"} include{matchedThreatsCount === 1 ? "s" : ""} a threat in the published {opponentName} aggregate snapshot (observed counts, not calibrated probabilities). Missing entries mean no repeated entry in the snapshot — never zero risk.
      </p>
    </section>
  );
}
