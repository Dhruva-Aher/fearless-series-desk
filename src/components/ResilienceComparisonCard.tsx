"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { championName } from "@/lib/data/champions";
import {
  createReserveResiliencePlan,
  RESERVE_RESILIENCE_ORIGINAL_ID,
  RESERVE_RESILIENCE_REPAIR_ID,
} from "@/lib/data/demo-plan";
import {
  loadReadiness,
  readinessChecks,
  readinessVerdict,
  saveReadiness,
  type ReadinessRecord,
} from "@/lib/coaching/readiness";
import { opponentBanWatchlist } from "@/lib/analytics/ban-watchlist";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { appliedRepair, sameRepair, setRepair, type RepairEdit } from "@/lib/strategy/apply-repair";
import { computeExposure } from "@/lib/strategy/exposure";
import { openTargetGame, rankRepairs, type RankedRepair } from "@/lib/strategy/rank-repairs";
import { compareMatchedDisruptions, disruptionSetKey, stressTestPlan } from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";
import type { CounterfactualWorkerResponse } from "@/workers/counterfactual.worker";
import { ChampionMark } from "./ChampionMark";
import { RepairReadiness } from "./RepairReadiness";

type TendencyRow = { championId: string; count: number; sampleSize: number };

const DISPLAY_LIMIT = 5;

function editLabel(edit: RepairEdit): string {
  return `G${edit.gameIndex} ${championName(edit.outgoingChampionId)} → ${championName(edit.incomingChampionId)}`;
}

export function ResilienceComparisonCard({
  state,
  baselineState: providedBaseline,
  pools,
  budget,
  opponentName,
  opponentTendencies,
  evidenceLoading = false,
  onApply,
  onUndo,
  canUndo = false,
  onReset,
}: {
  state: SeriesState;
  /** Immutable original locked draft reference; defaults to the original Karma plan. */
  baselineState?: SeriesState | null;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget: 0 | 1 | 2;
  opponentName: string;
  opponentTendencies?: { topBans: TendencyRow[]; topPicks: TendencyRow[] };
  evidenceLoading?: boolean;
  onApply: (next: SeriesState) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onReset: () => void;
}) {
  const baselineState = useMemo(
    () => providedBaseline ?? createReserveResiliencePlan(RESERVE_RESILIENCE_ORIGINAL_ID, state.opponentId),
    [providedBaseline, state.opponentId],
  );
  // The current draft with the original earlier-game picks: the coach's later
  // edits are kept, so "Before" and the search describe today's draft.
  const restored = useMemo(() => setRepair(state, baselineState, null), [state, baselineState]);
  const originalState = restored.state;
  const applied = appliedRepair(state, baselineState);
  const targetGame = openTargetGame(originalState);
  const tendencies = useMemo(
    () => (opponentTendencies ? { topBans: opponentTendencies.topBans } : undefined),
    [opponentTendencies],
  );

  // Every input of the search. A change drops cached results and stops the worker.
  const searchKey = useMemo(
    () =>
      JSON.stringify({
        budget,
        opponentId: originalState.opponentId,
        lockedGames: originalState.lockedGames ?? [],
        games: originalState.games.map((g) => ({
          i: g.gameIndex,
          p: g.plannedPicks,
          o: g.opponentPicks,
          b: g.priorityBans,
          ob: g.opponentBans ?? [],
        })),
        bans: tendencies?.topBans ?? [],
        pools,
      }),
    [originalState, budget, pools, tendencies],
  );

  const [cache, setCache] = useState<{ key: string; repairs: RankedRepair[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    requestIdRef.current += 1;
    setSearching(false);
    setRejection(null);
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, [searchKey]);

  const discovered = cache?.key === searchKey ? cache.repairs : null;

  const defaultRepair: RepairEdit = {
    gameIndex: 1,
    outgoingChampionId: RESERVE_RESILIENCE_ORIGINAL_ID,
    incomingChampionId: RESERVE_RESILIENCE_REPAIR_ID,
  };
  const [readiness, setReadiness] = useState<ReadinessRecord>({});
  useEffect(() => {
    setReadiness(loadReadiness(window.localStorage));
  }, []);
  const playable = (edit: RepairEdit) => readinessVerdict(readinessChecks(edit, pools.c9), readiness) !== "unplayable";

  // One primary recommendation: the top ranked search result the coach has not
  // ruled out, or the worked example until a search has run.
  const primary = discovered === null ? defaultRepair : (discovered.find((r) => playable(r.edit))?.edit ?? null);
  const shown = applied ?? primary;
  const ruledOut = (discovered ?? []).filter((r) => !playable(r.edit) && !sameRepair(r.edit, shown));
  const updateReadiness = (next: ReadinessRecord) => {
    setReadiness(next);
    saveReadiness(window.localStorage, next);
  };
  const preview = shown && !applied ? setRepair(state, baselineState, shown, pools) : null;
  const afterState = applied ? state : preview && preview.problems.length === 0 ? preview.state : originalState;
  const afterEdit = applied ?? (preview && preview.problems.length === 0 ? shown : null);
  const primaryProblems = primary && !sameRepair(primary, applied)
    ? setRepair(state, baselineState, primary, pools).problems
    : [];

  const apply = (edit: RepairEdit | null) => {
    const result = setRepair(state, baselineState, edit, pools);
    if (result.problems.length > 0) {
      setRejection(result.problems.join(" "));
      return;
    }
    setRejection(null);
    onApply(result.state);
  };

  const analysis = useMemo(() => {
    const before = stressTestPlan(originalState, pools, budget);
    const after = stressTestPlan(afterState, pools, budget);
    const matched = compareMatchedDisruptions(afterState, before.evaluatedSets, pools, after);
    const afterKeys = new Set(after.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const beforeKeys = new Set(before.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const removed = before.breakingSets.filter((s) => !afterKeys.has(disruptionSetKey(s.disruptions)));
    const added = after.breakingSets.filter((s) => !beforeKeys.has(disruptionSetKey(s.disruptions)));
    return { before, after, matched, removed, added };
  }, [originalState, afterState, pools, budget]);

  const searchNow = () =>
    setCache({ key: searchKey, repairs: rankRepairs(originalState, pools, budget, tendencies) });

  const runSearchInWorker = () => {
    const nextId = requestIdRef.current + 1;
    requestIdRef.current = nextId;
    if (typeof Worker === "undefined") {
      searchNow();
      return;
    }
    workerRef.current?.terminate();
    setSearching(true);
    try {
      const worker = new Worker(new URL("@/workers/counterfactual.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<CounterfactualWorkerResponse>) => {
        if (event.data.requestId !== requestIdRef.current) return;
        setCache({ key: searchKey, repairs: event.data.repairs });
        setSearching(false);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };
      worker.onerror = () => {
        if (requestIdRef.current !== nextId) return;
        setSearching(false);
        setRejection("The background search failed. Run it again.");
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };
      worker.postMessage({ requestId: nextId, state: originalState, pools, budget, tendencies });
    } catch {
      searchNow();
      setSearching(false);
    }
  };

  const watchlist = useMemo(
    () => opponentBanWatchlist(state, targetGame, tendencies),
    [state, targetGame, tendencies],
  );
  const exposure = useMemo(
    () => computeExposure(afterState, pools, targetGame, opponentBanWatchlist(afterState, targetGame, tendencies)),
    [afterState, pools, targetGame, tendencies],
  );
  const fatal = exposure.items.filter((i) => i.kind === "fatal");
  const conditional = exposure.items.filter((i) => i.kind === "conditional" && i.impact > 0);

  const primaryIsApplied = primary !== null && sameRepair(primary, applied);
  const primaryLabel = !primary
    ? discovered?.length ? "Every improving swap is ruled out" : "No improving swap found"
    : primaryIsApplied
      ? `Applied: ${editLabel(primary)}`
      : `${applied ? "Switch to" : "Apply"} ${editLabel(primary)}`;

  const beforeThreatSets = analysis.before.breakingSets.map((s) => {
    const key = disruptionSetKey(s.disruptions);
    const items = s.disruptions.map((d) => {
      const rows = d.kind === "ban" ? opponentTendencies?.topBans : opponentTendencies?.topPicks;
      const hit = rows?.find((r) => r.championId === d.championId);
      return {
        championId: d.championId,
        label: `${d.kind} ${championName(d.championId)}`,
        evidence: hit
          ? `${opponentName} ${d.kind} ${hit.count}/${hit.sampleSize}`
          : evidenceLoading ? "Snapshot loading" : "No snapshot entry",
      };
    });
    return {
      key,
      championId: items[0]?.championId ?? "",
      label: items.map((i) => i.label).join(" + "),
      hasEvidence: items.some((i) => !["No snapshot entry", "Snapshot loading"].includes(i.evidence)),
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
            Can one Game 1 pick protect Game 5?
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Before and after use the same role pools, opponent picks and budget ({budget}). Only the Game 1 pick changes.
            {searching
              ? ` Searching earlier-game counterfactuals off the main thread (budget-${budget})…`
              : discovered === null
                ? " Click “Run counterfactual search” to find other Game 1 picks."
                : discovered.length > 0
                  ? ` Discovered ${discovered.length} beneficial earlier-game swap${discovered.length === 1 ? "" : "s"} (budget-${budget}; top: ${editLabel(discovered[0].edit)}, ${discovered[0].beforeBroken} → ${discovered[0].breakingScenarios}).`
                  : analysis.before.status === "already-impossible"
                    ? " The current draft is already infeasible, so there is nothing to repair by search."
                    : ` No automatic single-pick swap reduced breaking scenarios under budget-${budget}.`}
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
            disabled={!primary || !playable(primary) || primaryIsApplied || primaryProblems.length > 0}
            onClick={() => primary && apply(primary)}
          >
            {primaryLabel}
          </button>
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
            disabled={!applied}
            onClick={() => apply(null)}
          >
            Restore G1 Karma
          </button>
          {onUndo ? (
            <button
              type="button"
              className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
              disabled={!canUndo}
              onClick={onUndo}
            >
              Undo last plan change
            </button>
          ) : null}
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
            onClick={onReset}
          >
            Reset
          </button>
        </div>
      </div>

      {rejection || primaryProblems.length > 0 || restored.problems.length > 0 ? (
        <p role="alert" className="mt-2 border border-line-strong px-2.5 py-1.5 text-xs font-semibold text-ink">
          {rejection
            ?? (primaryProblems.length > 0
              ? `Cannot apply this swap to your current draft. ${primaryProblems.join(" ")}`
              : `Your later edits are not compatible with the original Game 1 pick. ${restored.problems.join(" ")}`)}
        </p>
      ) : null}

      {budget > 0 && analysis.before.status !== "already-impossible" ? (
        <div className="mt-3 border-l-4 border-cyan bg-surface px-3 py-2" data-testid="plain-result">
          <p className="text-sm font-semibold text-ink">
            With {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} used in Game 1, {analysis.before.breakingDisruptionCount} of {analysis.before.testedDisruptions} tested opponent responses leave no legal five-role lineup for Game {targetGame}.
            {afterEdit ? ` With ${championName(afterEdit.incomingChampionId)} there instead: ${analysis.after.breakingDisruptionCount} of ${analysis.after.testedDisruptions}.` : ""}
          </p>
          {afterEdit && analysis.after.breakingDisruptionCount < analysis.before.breakingDisruptionCount ? (
            <p className="mt-1 text-xs text-muted">
              Coach takeaway: consider holding {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} back in Game 1. In these hypothetical pools it can still cover {new Intl.ListFormat("en", { type: "disjunction" }).format(COMPETITIVE_ROLES.filter((role) => pools.c9[role].includes(RESERVE_RESILIENCE_ORIGINAL_ID)))} later.
            </p>
          ) : null}
        </div>
      ) : null}

      {shown ? (
        <RepairReadiness
          checks={readinessChecks(shown, pools.c9)}
          record={readiness}
          onChange={updateReadiness}
        />
      ) : null}

      {ruledOut.map((repair) => (
        <p key={repair.id} className="mt-2 text-xs text-muted">
          Skipped {editLabel(repair.edit)}: you marked a champion it needs as unplayable.{" "}
          <button
            type="button"
            className="touch-target font-semibold text-cyan-ink underline"
            onClick={() => {
              const keys = new Set(readinessChecks(repair.edit, pools.c9).map((c) => c.key));
              updateReadiness(Object.fromEntries(
                Object.entries(readiness).filter(([key, value]) => value !== "unplayable" || !keys.has(key)),
              ));
            }}
          >
            Reconsider
          </button>
        </p>
      ))}

      <ol className="mt-3 grid gap-2 text-xs sm:grid-cols-4" aria-label="Coaching workflow steps">
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">1. Ban watchlist</span>
          <p className="mt-0.5 text-ink">
            {evidenceLoading
              ? `Loading ${opponentName} ban snapshot…`
              : watchlist.status === "ready"
                ? watchlist.entries
                    .map((e) => `${championName(e.championId)} (${[
                      e.seriesBans > 0 ? `banned ${e.seriesBans}× this series` : null,
                      e.historyLabel,
                    ].filter(Boolean).join(", ")})`)
                    .join(", ")
                : `No supported ban evidence for ${opponentName}.`}
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">2. Expose</span>
          <p className="mt-0.5 text-ink">
            {budget === 0
              ? "Budget 0 tests no opponent actions."
              : `${analysis.before.breakingDisruptionCount}/${analysis.before.testedDisruptions} valid sets break${evidenceLoading ? "" : ` (${matchedThreatsCount} hit snapshot)`}.`}
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">3. Repair</span>
          <p className="mt-0.5 text-ink">
            {searching
              ? "Searching…"
              : discovered === null
                ? "Ready to search earlier-game swaps."
                : discovered.length > 0
                  ? `${discovered.length} improving swap${discovered.length === 1 ? "" : "s"} found.`
                  : "No improving swap found."}
          </p>
        </li>
        <li className="border border-line px-2.5 py-1.5">
          <span className="font-semibold uppercase tracking-wider text-cyan-ink">4. Verify</span>
          <p className="mt-0.5 text-ink">
            {budget === 0
              ? "Nothing to verify at budget 0."
              : `${analysis.before.breakingDisruptionCount} → ${analysis.after.breakingDisruptionCount} breaks (${analysis.matched.matchedSurvived}/${analysis.matched.matchedTested} matched survive).`}
          </p>
        </li>
      </ol>

      {discovered && discovered.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-muted">Improving swaps (ranked):</span>
          {discovered.slice(0, DISPLAY_LIMIT).map((repair) => {
            const isApplied = sameRepair(repair.edit, applied);
            return (
              <button
                key={repair.id}
                type="button"
                aria-pressed={isApplied}
                disabled={isApplied}
                className={`touch-target border px-2 py-0.5 font-semibold text-ink hover:bg-cyan/10 ${isApplied ? "border-cyan bg-cyan/10" : "border-cyan/50"}`}
                onClick={() => apply(repair.edit)}
              >
                {isApplied ? "Applied: " : applied ? "Switch to " : "Apply "}
                {editLabel(repair.edit)} ({repair.beforeBroken} → {repair.breakingScenarios}
                {repair.predictedExposure !== null ? ` · exposure score ${repair.predictedExposure.toFixed(3)}` : " · exposure unknown"})
              </button>
            );
          })}
          {discovered.length > DISPLAY_LIMIT ? (
            <span className="text-muted">+{discovered.length - DISPLAY_LIMIT} lower-ranked</span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className={`border px-3 py-2 ${!applied ? "border-cyan" : "border-line"}`}>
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

        <div className={`border px-3 py-2 ${applied ? "border-cyan" : "border-line"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChampionMark championId={afterEdit?.incomingChampionId ?? RESERVE_RESILIENCE_ORIGINAL_ID} size="md" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {afterEdit ? `After · ${editLabel(afterEdit)} (${applied ? "applied" : "preview"})` : "After · no repair selected"}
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
            {budget === 0 || !afterEdit ? (
              "No comparison to explain."
            ) : (
              <>
                <span className="font-semibold">What changes:</span> using {championName(afterEdit.incomingChampionId)} instead of {championName(afterEdit.outgoingChampionId)} in Game {afterEdit.gameIndex} removes {analysis.removed.length} breaking set{analysis.removed.length === 1 ? "" : "s"}
                {analysis.added.length > 0 ? ` and exposes ${analysis.added.length} new one${analysis.added.length === 1 ? "" : "s"}` : " and exposes no new ones"}
                {` (matched survival: ${analysis.matched.matchedSurvived}/${analysis.matched.matchedTested}`}{analysis.matched.noLongerLegal > 0 ? `; ${analysis.matched.noLongerLegal} invalidated` : ""}).
              </>
            )}
          </p>
        </div>
      </div>

      <details className="mt-3 border border-line px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Evidence and method (not probabilities)</summary>
        <p className="mt-2 text-xs text-muted">
          {exposure.score === null
            ? "Exposure score: unknown (no supported ban evidence). Unknown is not zero."
            : `Exposure score ${exposure.score.toFixed(3)}${fatal.length > 0 ? `; a single ban breaks the plan: ${fatal.map((i) => championName(i.championId)).join(", ")}` : "; no watched ban breaks the plan alone"}${conditional.length > 0 ? `; only with a further action: ${conditional.map((i) => `${championName(i.championId)} (${i.followUpBreaks}/${i.followUpTested})`).join(", ")}` : ""}.`}
          {" "}A heuristic weighting of observed ban counts and role consequences, not a probability. The watchlist has no validated accuracy on this app’s inputs.
        </p>
        <p className="mt-2 text-xs text-muted">
          Historical evidence ({opponentName}): {evidenceLoading ? "loading" : matchedThreatsCount} of {beforeThreatSets.length} Game {targetGame} breaking scenario{beforeThreatSets.length === 1 ? "" : "s"} include{matchedThreatsCount === 1 ? "s" : ""} a threat in the published {opponentName} aggregate snapshot (observed counts, not calibrated probabilities). Missing entries mean no repeated entry in the snapshot — never zero risk.
        </p>
      </details>
    </section>
  );
}
