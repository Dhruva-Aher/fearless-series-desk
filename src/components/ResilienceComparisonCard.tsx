"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { championName } from "@/lib/data/champions";
import {
  applyReserveResilienceSwap,
  createReserveResiliencePlan,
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
import type { CounterfactualWorkerResponse } from "@/workers/counterfactual.worker";
import { paretoFrontier } from "@/lib/strategy/pareto";
import { COMPETITIVE_ROLES } from "@/lib/scenario/feasibility";
import { computeMaxUncoveredRoleDeficit } from "@/lib/analytics/stress-utility-eval";
import { predictPhase1BansLive } from "@/lib/analytics/live-phase1-predictor";
import { ChampionMark } from "./ChampionMark";

type TendencyRow = { championId: string; count: number; sampleSize: number };

function g1KeyDiffer(a: SeriesState, b: SeriesState): boolean {
  const ga = a.games.find((g) => g.gameIndex === 1)?.plannedPicks ?? [];
  const gb = b.games.find((g) => g.gameIndex === 1)?.plannedPicks ?? [];
  return ga.join(",") !== gb.join(",");
}

function g1ReplacementChampion(baseline: SeriesState, current: SeriesState): string | null {
  const baseG1 = baseline.games.find((g) => g.gameIndex === 1)?.plannedPicks ?? [];
  const curG1 = current.games.find((g) => g.gameIndex === 1)?.plannedPicks ?? [];
  return curG1.find((id) => !baseG1.includes(id)) ?? null;
}

export function ResilienceComparisonCard({
  state,
  baselineState: providedBaseline,
  pools,
  budget,
  opponentName,
  opponentTendencies,
  onApply,
  onReset,
}: {
  state: SeriesState;
  /** Immutable original locked draft reference; defaults to the original Karma plan. */
  baselineState?: SeriesState | null;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  opponentName: string;
  opponentTendencies?: { topBans: TendencyRow[]; topPicks: TendencyRow[] };
  onApply: (next: SeriesState) => void;
  onReset: () => void;
}) {
  // Always anchor the "Before" column to the immutable baseline, regardless of which
  // alternative (Bard, Milio, etc.) the user applies.
  const baselineState = useMemo(
    () => providedBaseline ?? createReserveResiliencePlan(RESERVE_RESILIENCE_ORIGINAL_ID, state.opponentId),
    [providedBaseline, state.opponentId],
  );
  const defaultAfterState = useMemo(
    () => applyReserveResilienceSwap(baselineState, RESERVE_RESILIENCE_REPAIR_ID),
    [baselineState],
  );

  // Full cache key covering ALL draft inputs, locks, active game, budget, and role pools.
  const searchKey = useMemo(
    () =>
      JSON.stringify({
        budget,
        activeGameIndex: baselineState.activeGameIndex,
        lockedGames: baselineState.lockedGames ?? [],
        games: baselineState.games.map((g) => ({
          i: g.gameIndex,
          p: g.plannedPicks,
          o: g.opponentPicks,
          b: g.priorityBans,
        })),
        pools,
      }),
    [baselineState, budget, pools],
  );

  const [discoveredCache, setDiscoveredCache] = useState<{ key: string; swaps: CounterfactualSwap[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  // Cancel stale in-flight searches whenever any draft input changes.
  useEffect(() => {
    requestIdRef.current += 1;
    setSearching(false);
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, [searchKey]);

  const discovered = discoveredCache?.key === searchKey ? discoveredCache.swaps : null;

  const paretoSwaps = useMemo(() => {
    if (!discovered || discovered.length === 0) return [];
    const mapped = discovered.map((swap) => {
      // Anchor to the open/target game (never activeGameIndex) so switching tabs cannot alter metrics.
      const openTarget = swap.state.games.find((g) => !(swap.state.lockedGames ?? []).includes(g.gameIndex));
      const targetIdx = (openTarget?.gameIndex ?? 5) as 1 | 2 | 3 | 4 | 5;
      const spentAfter = new Set(
        swap.state.games
          .filter((g) => g.gameIndex < targetIdx)
          .flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]),
      );
      const targetGame = swap.state.games.find((g) => g.gameIndex === targetIdx);
      const afterStress = stressTestPlan(swap.state, pools, budget);
      // Real exact bipartite-matching worst-case uncovered role deficit (never binary approximation).
      const worstCaseUncoveredRoles = computeMaxUncoveredRoleDeficit(
        pools.c9,
        spentAfter,
        targetIdx,
        afterStress.breakingSets,
        targetGame?.priorityBans ?? [],
        targetGame?.opponentPicks ?? [],
      );
      // Real live unspent role-pool option depth across all 5 competitive roles.
      const liveByRole = Object.fromEntries(
        COMPETITIVE_ROLES.map((role) => [role, pools.c9[role].filter((id) => !spentAfter.has(id))]),
      ) as Record<(typeof COMPETITIVE_ROLES)[number], string[]>;
      const remainingFlexibility = COMPETITIVE_ROLES.reduce(
        (sum, role) => sum + liveByRole[role].length,
        0,
      );
      const breakingChamps = new Set(
        afterStress.breakingSets.flatMap((s) => s.disruptions.map((d) => d.championId)),
      );
      // Consequence-weighted predicted exposure: ONLY scores predicted bans that belong to C9's
      // unspent pool, weighted by structural impact (1.0 if breaking, else 1 / tightest role depth).
      // Missing forecast stays null (NEVER 0) so unknown evidence cannot outrank real data.
      const swapForecast = predictPhase1BansLive(
        swap.state,
        targetIdx,
        opponentTendencies,
        COMPETITIVE_ROLES.flatMap((r) => pools.c9[r]),
        5,
      );
      const predictedExposure: number | null =
        swapForecast.status === "ready"
          ? swapForecast.predictions.reduce((sum, p) => {
              const roleDepths = COMPETITIVE_ROLES
                .filter((role) => liveByRole[role].includes(p.championId))
                .map((role) => liveByRole[role].length);
              if (roleDepths.length === 0) return sum; // ignore off-pool bans like Yone/Gwen
              const minDepth = Math.min(...roleDepths);
              const impact = breakingChamps.has(p.championId) ? 1 : 1 / Math.max(1, minDepth);
              return sum + p.ensembleScore * impact;
            }, 0)
          : null;
      return {
        id: `g${swap.gameIndex}-${swap.outgoingChampionId}-${swap.incomingChampionId}`,
        breakingScenarios: swap.afterBroken,
        changedSelections: 1,
        worstCaseUncoveredRoles,
        remainingFlexibility,
        predictedExposure,
        swap,
      };
    });
    return paretoFrontier(mapped).sort((a, b) => {
      if (a.breakingScenarios !== b.breakingScenarios) return a.breakingScenarios - b.breakingScenarios;
      if (a.worstCaseUncoveredRoles !== b.worstCaseUncoveredRoles) return a.worstCaseUncoveredRoles - b.worstCaseUncoveredRoles;
      if (a.predictedExposure !== null && b.predictedExposure !== null && a.predictedExposure !== b.predictedExposure) {
        return a.predictedExposure - b.predictedExposure;
      }
      if (b.remainingFlexibility !== a.remainingFlexibility) return b.remainingFlexibility - a.remainingFlexibility;
      return a.id.localeCompare(b.id);
    });
  }, [discovered, pools, budget, opponentTendencies]);

  // One consistent forecast-ranked primary recommendation across the entire card.
  const topDiscovered = paretoSwaps[0]?.swap ?? null;

  const isModifiedFromBaseline = g1KeyDiffer(baselineState, state);
  const appliedChampionId = isModifiedFromBaseline
    ? g1ReplacementChampion(baselineState, state)
    : null;
  const afterState = isModifiedFromBaseline
    ? state
    : topDiscovered
      ? topDiscovered.state
      : defaultAfterState;
  const afterChampionId = appliedChampionId
    ?? topDiscovered?.incomingChampionId
    ?? RESERVE_RESILIENCE_REPAIR_ID;

  const analysis = useMemo(() => {
    const before = stressTestPlan(baselineState, pools, budget);
    const after = stressTestPlan(afterState, pools, budget);
    const matched = compareMatchedDisruptions(afterState, before.evaluatedSets, pools, after);
    const afterKeys = new Set(after.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const beforeKeys = new Set(before.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const removed = before.breakingSets.filter((s) => !afterKeys.has(disruptionSetKey(s.disruptions)));
    const added = after.breakingSets.filter((s) => !beforeKeys.has(disruptionSetKey(s.disruptions)));
    return { before, after, matched, removed, added };
  }, [baselineState, afterState, pools, budget]);

  const runSearchInWorker = () => {
    const nextId = requestIdRef.current + 1;
    requestIdRef.current = nextId;
    if (typeof Worker === "undefined") {
      const swaps = discoverEarlierGameCounterfactuals(baselineState, pools, budget, 5);
      setDiscoveredCache({ key: searchKey, swaps });
      return;
    }
    workerRef.current?.terminate();
    setSearching(true);
    try {
      const worker = new Worker(new URL("@/workers/counterfactual.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<CounterfactualWorkerResponse>) => {
        if (event.data.requestId !== requestIdRef.current) return;
        setDiscoveredCache({ key: searchKey, swaps: event.data.swaps });
        setSearching(false);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };
      worker.onerror = () => {
        if (requestIdRef.current !== nextId) return;
        setSearching(false);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };
      worker.postMessage({
        requestId: nextId,
        state: baselineState,
        pools,
        budget,
        maxResults: 5,
      });
    } catch {
      const swaps = discoverEarlierGameCounterfactuals(baselineState, pools, budget, 5);
      setDiscoveredCache({ key: searchKey, swaps });
      setSearching(false);
    }
  };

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
  const openTargetGameIdx = (
    baselineState.games.find((g) => !(baselineState.lockedGames ?? []).includes(g.gameIndex))?.gameIndex ?? 5
  ) as 1 | 2 | 3 | 4 | 5;
  // Evaluate live forecast on the CURRENT state (not frozen baselineState) so applying
  // a swap like G1 Karma -> Bard immediately removes Bard from predicted G5 bans.
  const liveForecast = useMemo(
    () =>
      predictPhase1BansLive(
        state,
        openTargetGameIdx,
        opponentTendencies,
        COMPETITIVE_ROLES.flatMap((r) => pools.c9[r]),
        5,
      ),
    [state, openTargetGameIdx, opponentTendencies, pools.c9],
  );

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
            {searching
              ? ` Searching earlier-game counterfactuals off the main thread (budget-${budget})…`
              : discovered === null
                ? " Click “Run counterfactual search” to discover earlier-game swaps in a background worker."
                : topDiscovered
                  ? ` Discovered ${discovered.length} beneficial earlier-game swap${discovered.length === 1 ? "" : "s"} (budget-${budget}; top: G${topDiscovered.gameIndex} ${championName(topDiscovered.outgoingChampionId)} → ${championName(topDiscovered.incomingChampionId)}, ${topDiscovered.beforeBroken} → ${topDiscovered.afterBroken}).`
                  : ` No automatic single-pick swap reduced vulnerabilities under budget-${budget}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
            disabled={searching}
            onClick={runSearchInWorker}
          >
            {searching ? `Searching (b=${budget})…` : `Run counterfactual search (b=${budget})`}
          </button>
          <button
            type="button"
            className="touch-target bg-cyan px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
            disabled={isModifiedFromBaseline && (!topDiscovered || appliedChampionId === topDiscovered.incomingChampionId)}
            onClick={() => onApply(topDiscovered ? topDiscovered.state : defaultAfterState)}
          >
            {isModifiedFromBaseline && appliedChampionId
              ? `Repair applied (G1 ${championName(appliedChampionId)})`
              : topDiscovered
                ? `Apply G${topDiscovered.gameIndex} ${championName(topDiscovered.outgoingChampionId)} → ${championName(topDiscovered.incomingChampionId)}`
                : "Apply G1 Karma → Milio"}
          </button>
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
            disabled={!isModifiedFromBaseline}
            onClick={() => onApply(baselineState)}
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

      <ol className="mt-3 grid gap-2 text-xs sm:grid-cols-4" aria-label="Coaching workflow steps">
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">
            1. Predict {isModifiedFromBaseline ? "(repaired plan)" : "(live approx.)"}
          </span>
          <p className="mt-0.5 text-ink">
            {liveForecast.status === "insufficient-evidence"
              ? `Waiting for ${opponentName} ban snapshot…`
              : liveForecast.predictions.length > 0
                ? `Top-5: ${liveForecast.predictions.map((p) => championName(p.championId)).join(", ")}.`
                : `No live ban candidates for ${opponentName}.`}
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">2. Expose</span>
          <p className="mt-0.5 text-ink">
            {analysis.before.breakingDisruptionCount}/{analysis.before.testedDisruptions} valid sets break ({matchedThreatsCount} hit snapshot).
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">3. Repair</span>
          <p className="mt-0.5 text-ink">
            {searching
              ? "Searching off-thread…"
              : paretoSwaps.length > 0
                ? `${paretoSwaps.length} Pareto-efficient swap${paretoSwaps.length === 1 ? "" : "s"} found.`
                : discovered === null
                  ? "Ready to run Web Worker search."
                  : "No improving swap found."}
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">4. Verify</span>
          <p className="mt-0.5 text-ink">
            {analysis.before.breakingDisruptionCount} → {analysis.after.breakingDisruptionCount} breaks ({analysis.matched.matchedSurvived}/{analysis.matched.matchedTested} matched survive).
          </p>
        </li>
      </ol>

      {paretoSwaps.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-muted">Pareto-efficient alternatives (forecast-ranked):</span>
          {paretoSwaps.map(({ id, swap, predictedExposure }, idx) => (
            <button
              key={id}
              type="button"
              className={`touch-target border px-2 py-0.5 font-semibold text-ink hover:bg-cyan/10 ${idx === 0 ? "border-cyan bg-cyan/5" : "border-cyan/50"}`}
              onClick={() => onApply(swap.state)}
            >
              G{swap.gameIndex} {championName(swap.outgoingChampionId)} → {championName(swap.incomingChampionId)} ({swap.beforeBroken} → {swap.afterBroken}
              {predictedExposure !== null ? ` · risk ${predictedExposure.toFixed(3)}` : " · no forecast"})
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className={`border px-3 py-2 ${!isModifiedFromBaseline ? "border-cyan" : "border-line"}`}>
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

        <div className={`border px-3 py-2 ${isModifiedFromBaseline ? "border-cyan" : "border-line"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChampionMark championId={afterChampionId} size="md" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  After · G1 {championName(afterChampionId)}
                </p>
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
