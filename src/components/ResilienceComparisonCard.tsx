"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { championName } from "@/lib/data/champions";
import {
  createReserveResiliencePlan,
  RESERVE_RESILIENCE_ORIGINAL_ID,
  RESERVE_RESILIENCE_REPAIR_ID,
} from "@/lib/data/demo-plan";
import { establishedPicks, type Decision } from "@/lib/coaching/preparation";
import {
  effectivePools,
  loadReadiness,
  poolFingerprint,
  saveReadiness,
  type ReadinessRecord,
} from "@/lib/coaching/readiness";
import { opponentBanWatchlist } from "@/lib/analytics/ban-watchlist";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { appliedRepair, sameRepair, setRepair, type RepairEdit } from "@/lib/strategy/apply-repair";
import { computeExposure } from "@/lib/strategy/exposure";
import { openTargetGame, type RankedRepair } from "@/lib/strategy/rank-repairs";
import { compareMatchedDisruptions, disruptionSetKey, evaluatePlanFeasibility, stressTestPlan } from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";
import { searchRepairs, type CounterfactualWorkerResponse } from "@/lib/coaching/search";
import { ChampionMark } from "./ChampionMark";
import { CoachDecision } from "./CoachDecision";

type TendencyRow = { championId: string; count: number; sampleSize: number };

const DISPLAY_LIMIT = 5;

const editKey = (edit: RepairEdit) => `${edit.gameIndex}:${edit.outgoingChampionId}:${edit.incomingChampionId}`;

function editLabel(edit: RepairEdit): string {
  return `G${edit.gameIndex} ${championName(edit.outgoingChampionId)} → ${championName(edit.incomingChampionId)}`;
}

export function ResilienceComparisonCard({
  state,
  baselineState: providedBaseline,
  pools: configuredPools,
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

  const fingerprint = poolFingerprint(configuredPools.c9);
  const [answers, setAnswers] = useState<{ fingerprint: string; record: ReadinessRecord }>({ fingerprint: "", record: {} });
  useEffect(() => {
    setAnswers({ fingerprint, record: loadReadiness(window.localStorage, fingerprint) });
  }, [fingerprint]);
  // Answers given for other pools are never carried across.
  const readiness = useMemo(() => (answers.fingerprint === fingerprint ? answers.record : {}), [answers, fingerprint]);
  // Once the coach has answered anything, results follow the answers, including
  // taking the last one back.
  const [answered, setAnswered] = useState(false);
  const hasAnswers = answered || Object.keys(readiness).length > 0;
  // "Needs practice" champion-roles the applied plan is counting on.
  const [assumed, setAssumed] = useState<string[]>([]);
  // The pools a given draft may use: readiness never re-judges champions it
  // leaves in earlier games, only what is swapped in, freed or still to pick.
  const poolsFor = useCallback(
    (draft: SeriesState, practising: readonly string[]) => ({
      c9: effectivePools(configuredPools.c9, readiness, new Set(practising), establishedPicks(originalState, draft)),
      opponent: configuredPools.opponent,
    }),
    [configuredPools, readiness, originalState],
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
        pools: configuredPools,
        readiness,
      }),
    [originalState, budget, configuredPools, tendencies, readiness],
  );

  const [cache, setCache] = useState<{ key: string; repairs: RankedRepair[]; decision: Decision | null } | null>(null);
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

  const result = cache?.key === searchKey ? cache : null;
  const decision = result?.decision ?? null;

  const defaultRepair: RepairEdit = {
    gameIndex: 1,
    outgoingChampionId: RESERVE_RESILIENCE_ORIGINAL_ID,
    incomingChampionId: RESERVE_RESILIENCE_REPAIR_ID,
  };
  // Swaps the coach's answers rule out are not offered.
  const ready = decision ? new Set(decision.readySwaps.map(editKey)) : null;
  const discovered = result ? result.repairs.filter((r) => !ready || ready.has(editKey(r.edit))) : null;
  // One primary recommendation: the best option found, or the worked example
  // until a search has run.
  const best = decision?.best ?? null;
  const primary = discovered === null ? defaultRepair : best ? best.edit : (discovered[0]?.edit ?? null);
  const prepared = best?.prepared ?? [];
  const preparedKeys = prepared.map((c) => c.key);
  const needsPreparation = preparedKeys.some((key) => !assumed.includes(key));
  const shown = applied ?? primary;
  const drafted = shown && !applied ? setRepair(state, baselineState, shown) : null;
  const preview = shown && drafted ? setRepair(state, baselineState, shown, poolsFor(drafted.state, preparedKeys)) : null;
  const afterState = applied ? state : preview && preview.problems.length === 0 ? preview.state : originalState;
  const afterEdit = applied ?? (preview && preview.problems.length === 0 ? shown : null);
  const problemsWith = (edit: RepairEdit, practising: readonly string[]) =>
    setRepair(state, baselineState, edit, poolsFor(setRepair(state, baselineState, edit).state, practising)).problems;
  const primaryProblems = primary && !sameRepair(primary, applied) ? problemsWith(primary, preparedKeys) : [];
  const appliedUnplayable = applied !== null && !evaluatePlanFeasibility(state, poolsFor(state, assumed)).feasible;

  const apply = (edit: RepairEdit | null, practising: string[] = []) => {
    // Restoring must always work, so it is checked against the full pools.
    const usable = edit
      ? poolsFor(setRepair(state, baselineState, edit).state, practising)
      : configuredPools;
    const result = setRepair(state, baselineState, edit, usable);
    if (result.problems.length > 0) {
      setRejection(result.problems.join(" "));
      return;
    }
    setRejection(null);
    setAssumed(practising);
    onApply(result.state);
  };

  // A conditional preview is only meaningful with the practice it depends on.
  const viewKeys = !applied && preview && afterEdit ? preparedKeys : assumed;
  const viewKeyText = viewKeys.join();
  const analysis = useMemo(() => {
    const afterPools = poolsFor(afterState, viewKeys);
    const before = stressTestPlan(originalState, poolsFor(originalState, assumed), budget);
    const after = stressTestPlan(afterState, afterPools, budget);
    const matched = compareMatchedDisruptions(afterState, before.evaluatedSets, afterPools, after);
    const afterKeys = new Set(after.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const beforeKeys = new Set(before.breakingSets.map((s) => disruptionSetKey(s.disruptions)));
    const removed = before.breakingSets.filter((s) => !afterKeys.has(disruptionSetKey(s.disruptions)));
    const added = after.breakingSets.filter((s) => !beforeKeys.has(disruptionSetKey(s.disruptions)));
    return { before, after, matched, removed, added };
  }, [originalState, afterState, poolsFor, assumed, viewKeyText, budget]); // eslint-disable-line react-hooks/exhaustive-deps

  const runSearch = () => {
    const nextId = requestIdRef.current + 1;
    requestIdRef.current = nextId;
    const request = { requestId: nextId, state: originalState, pools: configuredPools, budget, tendencies, readiness };
    const searchHere = () => {
      const { repairs, decision } = searchRepairs(request);
      setCache({ key: searchKey, repairs, decision });
      setSearching(false);
    };
    if (typeof Worker === "undefined") {
      searchHere();
      return;
    }
    workerRef.current?.terminate();
    setSearching(true);
    try {
      const worker = new Worker(new URL("@/workers/counterfactual.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<CounterfactualWorkerResponse>) => {
        if (event.data.requestId !== requestIdRef.current) return;
        setCache({ key: searchKey, repairs: event.data.repairs, decision: event.data.decision });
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
      worker.postMessage(request);
    } catch {
      searchHere();
    }
  };

  // A recorded answer must change the recommendation without another click.
  // Declared after the effect that cancels the previous search.
  useEffect(() => {
    if (hasAnswers) runSearch();
  }, [searchKey, hasAnswers]); // eslint-disable-line react-hooks/exhaustive-deps

  const watchlist = useMemo(
    () => opponentBanWatchlist(state, targetGame, tendencies),
    [state, targetGame, tendencies],
  );
  const exposure = useMemo(
    () => computeExposure(afterState, poolsFor(afterState, viewKeys), targetGame, opponentBanWatchlist(afterState, targetGame, tendencies)),
    [afterState, poolsFor, viewKeyText, targetGame, tendencies], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const fatal = exposure.items.filter((i) => i.kind === "fatal");
  const conditional = exposure.items.filter((i) => i.kind === "conditional" && i.impact > 0);

  const primaryIsApplied = primary !== null && sameRepair(primary, applied) && !needsPreparation;
  const practiceLabel = prepared.map((c) => `${championName(c.championId)} ${c.role}`).join(" + ");
  const primaryLabel = !primary
    ? practiceLabel ? `Plan on practising ${practiceLabel}` : "No improving swap found"
    : primaryIsApplied
      ? `Applied: ${editLabel(primary)}`
      : `${applied ? "Switch to" : "Apply"} ${editLabel(primary)}${practiceLabel ? ` (practise ${practiceLabel})` : ""}`;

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
                    : practiceLabel
                      ? " No swap helps without practice; see the conditional option below."
                      : ` No automatic single-pick swap reduced breaking scenarios under budget-${budget}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
            disabled={searching}
            onClick={runSearch}
          >
            {searching ? `Searching (b=${budget})…` : `Run counterfactual search (b=${budget})`}
          </button>
          <button
            type="button"
            className="touch-target bg-cyan px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
            disabled={searching || (!primary && !needsPreparation) || primaryIsApplied || primaryProblems.length > 0}
            onClick={() => apply(primary, preparedKeys)}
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
              onClick={() => { setAssumed([]); onUndo(); }}
            >
              Undo last plan change
            </button>
          ) : null}
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
            onClick={() => { setAssumed([]); onReset(); }}
          >
            Reset
          </button>
        </div>
      </div>

      {appliedUnplayable ? (
        <p role="alert" className="mt-2 border border-danger px-2.5 py-1.5 text-xs font-semibold text-ink">
          The applied plan needs a champion you have marked as not playable now. Restore G1 {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} or change that answer.
        </p>
      ) : null}
      {assumed.length > 0 ? (
        <p className="mt-2 border border-warn px-2.5 py-1.5 text-xs font-semibold text-ink">
          Conditional: the counts below assume practice on {assumed.map((key) => { const [id, role] = key.split(":"); return `${championName(id)} ${role}`; }).join(" and ")}.
        </p>
      ) : null}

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
            {afterEdit ? ` With ${championName(afterEdit.incomingChampionId)} there instead${!applied && needsPreparation ? ", once practised" : ""}: ${analysis.after.breakingDisruptionCount} of ${analysis.after.testedDisruptions}.` : ""}
          </p>
          {afterEdit && analysis.after.breakingDisruptionCount < analysis.before.breakingDisruptionCount ? (
            <p className="mt-1 text-xs text-muted">
              Coach takeaway: consider holding {championName(RESERVE_RESILIENCE_ORIGINAL_ID)} back in Game 1. In these hypothetical pools it can still cover {new Intl.ListFormat("en", { type: "disjunction" }).format(COMPETITIVE_ROLES.filter((role) => configuredPools.c9[role].includes(RESERVE_RESILIENCE_ORIGINAL_ID)))} later.
            </p>
          ) : null}
        </div>
      ) : null}

      <CoachDecision
        decision={decision}
        pools={configuredPools.c9}
        shown={shown}
        record={readiness}
        targetGame={targetGame}
        searching={searching}
        onChange={(record) => {
          setAnswered(true);
          setAnswers({ fingerprint, record });
          setAssumed((keys) => keys.filter((key) => record[key] === "practice"));
          saveReadiness(window.localStorage, fingerprint, record);
        }}
      />

      {decision && analysis.before.testedDisruptions !== decision.universe.length ? (
        <p className="mt-2 text-xs text-muted">
          The comparison counts {decision.universe.length} responses and the figures below count {analysis.before.testedDisruptions}: a ban on a champion your players cannot use today is left out below.
        </p>
      ) : null}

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
                  : practiceLabel
                    ? "No swap works without practice."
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
                  {analysis.before.status === "already-impossible"
                    ? "Already broken: no legal lineup"
                    : `${analysis.before.breakingDisruptionCount} breaking / ${analysis.before.testedDisruptions} valid sets`}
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
                  {analysis.after.status === "already-impossible"
                    ? "Already broken: no legal lineup"
                    : `${analysis.after.breakingDisruptionCount} breaking / ${analysis.after.testedDisruptions} valid sets`}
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
