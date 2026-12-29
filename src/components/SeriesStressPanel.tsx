"use client";

import { useEffect, useMemo, useState } from "react";
import { championName } from "@/lib/data/champions";
import { ChampionMark } from "./ChampionMark";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";
import {
  applyDisruptionsForPreview,
  evaluatePlanFeasibility,
  previewRepair,
  stressTestPlan,
  type StressRepair,
  type StressResult,
} from "@/lib/strategy/stress";

export function SeriesStressPanel({
  state,
  pools,
  hypothetical,
  onApply,
  onUndo,
  canUndo = false,
  budget,
  onBudgetChange,
}: {
  state: SeriesState;
  pools: { c9: RolePools; opponent: RolePools | null };
  hypothetical: boolean;
  onApply: (next: SeriesState) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  budget: 0 | 1 | 2;
  onBudgetChange: (budget: 0 | 1 | 2) => void;
}) {
  const [preview, setPreview] = useState<StressRepair | null>(null);
  const [appliedRepair, setAppliedRepair] = useState<StressRepair | null>(null);
  useEffect(() => {
    setPreview(null);
    setAppliedRepair(null);
  }, [state.opponentId, state.format]);
  useEffect(() => {
    if (!canUndo) setAppliedRepair(null);
  }, [canUndo]);
  const result: StressResult = useMemo(() => stressTestPlan(state, pools, budget), [state, pools, budget]);
  const previewState = preview ? previewRepair(state, preview) : null;
  const previewResult = previewState ? stressTestPlan(previewState, pools, budget) : null;
  const previewDisruption = previewState && result.breakingDisruptions.length > 0
    ? applyDisruptionsForPreview(previewState, result.breakingDisruptions)
    : null;
  const previewSurvivesSame = Boolean(
    previewState
    && evaluatePlanFeasibility(previewState, pools).feasible
    && (!previewDisruption || evaluatePlanFeasibility(previewDisruption, pools).feasible),
  );
  const broken = result.breakingDisruptions.length > 0
    ? applyDisruptionsForPreview(state, result.breakingDisruptions)
    : null;
  const contested = result.breakingDisruptions.map((item) => item.championId);

  return (
    <section className="border border-line bg-surface-raised px-4 py-3" aria-labelledby="stress-heading">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="eyebrow text-cyan-ink">Series stress test</p>
          <h2 id="stress-heading" className="mt-1 text-base font-semibold text-ink">
            Smallest opponent action that breaks this plan
          </h2>
        </div>
        <label className="text-xs text-muted">
          Disruption budget
          <select
            className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink"
            value={budget}
            onChange={(event) => onBudgetChange(Number(event.target.value) as 0 | 1 | 2)}
          >
            <option value={0}>No extra interference</option>
            <option value={1}>One opponent action</option>
            <option value={2}>Two opponent actions</option>
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-faint">
        {hypothetical
          ? "Hypothetical exercise pools. Not a live roster and not a historical recommendation. Survival counts are not win probabilities."
          : "Uses the current illustrative or coach-configured pools. Survival counts are not win probabilities."}
      </p>

      <ol className="mt-3 grid gap-2 sm:grid-cols-5">
        {state.games.map((game) => (
          <li key={game.gameIndex} className="border border-line bg-surface px-2 py-2">
            <p className="text-xs font-semibold text-ink">Game {game.gameIndex}{state.lockedGames?.includes(game.gameIndex) ? " · locked" : ""}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {game.plannedPicks.length === 0 ? <span className="text-xs text-faint">Open</span> : game.plannedPicks.map((id) => (
                <span key={id} className={`inline-flex items-center gap-1 ${contested.includes(id) ? "ring-1 ring-warn" : ""}`} title={championName(id)}>
                  <ChampionMark championId={id} size="sm" />
                  <span className="text-[11px] text-ink">{championName(id)}</span>
                </span>
              ))}
            </div>
            {game.opponentPicks.length > 0 ? (
              <p className="mt-1 text-[11px] text-muted">Opponent: {game.opponentPicks.map(championName).join(", ")}</p>
            ) : null}
          </li>
        ))}
      </ol>

      <p className="mt-3 text-sm text-ink" role="status">{result.explanation}</p>
      <p className="mt-1 text-xs text-muted">{result.searchCoverage}</p>
      <p className="mt-1 text-xs text-muted">
        Tested {result.testedDisruptions} · survived {result.survivedDisruptions}
        {result.breakingDisruptionCount > 0 ? ` · broke ${result.breakingDisruptionCount}` : ""}
        {result.minimumBreakingBudget !== null ? ` · smallest breaking budget ${result.minimumBreakingBudget}` : ""}
        {result.projected ? " · later games projected from the planned spends" : ""}
      </p>
      {result.witness ? (
        <div className="mt-2 border border-warn/40 px-3 py-2">
          <p className="text-sm text-warn">
            Witness · Game {result.witness.gameIndex}
            {result.witness.roles.length > 0 ? ` · ${result.witness.roles.join(", ")}` : ""}
          </p>
          <p className="mt-1 text-xs text-muted">{result.witness.explanation}</p>
          {result.witness.championIds.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {result.witness.championIds.map((championId) => (
                <span key={championId} className="inline-flex items-center gap-1 text-xs text-ink">
                  <ChampionMark championId={championId} size="sm" />
                  {championName(championId)}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {broken && result.breakingDisruptions[0] ? (
        <p className="mt-1 text-xs text-muted">
          Tested disruption: {result.breakingDisruptions.map((item) => `${item.kind} ${championName(item.championId)}`).join(" + ")}.
        </p>
      ) : null}

      {result.repairs.length > 0 ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Minimum-change repairs</p>
          {result.repairs.slice(0, 3).map((repair) => (
            <div key={`${repair.explanation}-${repair.incomingChampionId}`} className="flex flex-wrap items-center gap-2 border border-line px-2 py-2">
              <p className="text-sm text-ink">
                {repair.explanation} {repair.changedSelections} change{repair.changedSelections === 1 ? "" : "s"}.
                {repair.survivesSameDisruption ? " The same disruption no longer breaks the plan." : " This restores the current board; re-run the stress test after applying."}
              </p>
              <button type="button" className="touch-target border border-line-strong px-2 py-1 text-xs font-semibold text-ink" onClick={() => setPreview(repair)}>
                Preview
              </button>
              <button
                type="button"
                className="touch-target bg-cyan px-2 py-1 text-xs font-semibold text-paper"
                onClick={() => {
                  onApply(previewRepair(state, repair));
                  setAppliedRepair(repair);
                  setPreview(null);
                }}
              >
                Apply
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {preview && previewResult ? (
        <div className="mt-3 border border-cyan/30 px-3 py-2">
          <p className="text-sm text-ink">Before: {result.explanation}</p>
          <p className="mt-1 text-sm text-ink">
            {previewSurvivesSame
              ? "After this repair, the same disruption no longer breaks the plan."
              : "After this repair, the same disruption still breaks the plan."}
          </p>
          <p className="mt-1 text-sm text-ink">Re-run: {previewResult.explanation}</p>
          <p className="mt-1 text-xs text-muted">{previewResult.searchCoverage}</p>
          <button type="button" className="mt-2 text-xs font-semibold text-cyan-ink underline" onClick={() => setPreview(null)}>
            Close preview
          </button>
        </div>
      ) : null}
      {appliedRepair ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted">Applied repair: {appliedRepair.explanation}</p>
          {onUndo ? (
            <button
              type="button"
              className="touch-target border border-line-strong px-2 py-1 text-xs font-semibold text-ink disabled:opacity-40"
              disabled={!canUndo}
              onClick={() => {
                setAppliedRepair(null);
                onUndo?.();
              }}
            >
              Undo last plan change
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
