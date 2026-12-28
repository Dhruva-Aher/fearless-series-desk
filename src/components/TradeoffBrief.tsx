"use client";

import { championName } from "@/lib/data/champions";
import type { ScenarioResult } from "@/lib/scenario/simulate";

function jungleLine(result: ScenarioResult): string {
  const jungle = result.terminalResilience?.roles.find((role) => role.role === "jungle");
  if (!jungle) return "No later game remains.";
  if (jungle.optionCount === 0) return `Game ${result.terminalResilience?.gameIndex} jungle has no remaining option.`;
  const contested = jungle.contestedChampionIds.length > 0
    ? ` Contested by the opponent pool: ${jungle.contestedChampionIds.map(championName).join(", ")}.`
    : " None of these jungle options are in the opponent pool.";
  return `Game ${result.terminalResilience?.gameIndex} jungle options: ${jungle.options.map(championName).join(", ")} (${jungle.optionCount}).${contested}`;
}

export function TradeoffBrief({
  keep,
  alternative,
  keepLabel,
  alternativeLabel,
  reserveFuturePicks,
  onApplyAlternative,
  onUndo,
  canUndo,
}: {
  keep: ScenarioResult;
  alternative: ScenarioResult;
  keepLabel: string;
  alternativeLabel: string;
  reserveFuturePicks: boolean;
  onApplyAlternative?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
}) {
  const complete = keep.projection === "complete" && alternative.projection === "complete";
  const keepFeasible = keep.c9Composition.status === "feasible" && keep.opponentComposition.status === "feasible";
  const altFeasible = alternative.c9Composition.status === "feasible" && alternative.opponentComposition.status === "feasible";
  const keepJungle = keep.terminalResilience?.roles.find((role) => role.role === "jungle");
  const altJungle = alternative.terminalResilience?.roles.find((role) => role.role === "jungle");
  const distinguishingContest = keepJungle?.contestedChampionIds.find((id) => !altJungle?.options.includes(id));

  return (
    <section className="border border-cyan/40 bg-surface-raised px-3 py-3" aria-labelledby="tradeoff-brief-heading">
      <p className="eyebrow">Series decision</p>
      <h3 id="tradeoff-brief-heading" className="mt-1 text-sm font-semibold text-ink">
        {keepLabel} versus {alternativeLabel}
      </h3>
      {!complete ? (
        <p className="mt-2 text-xs text-warn">
          {keep.missingPrerequisite ?? alternative.missingPrerequisite ?? "Finish both legal drafts before reading a future consequence."}
        </p>
      ) : (
        <dl className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
          <div>
            <dt className="font-semibold text-ink">Current compositions</dt>
            <dd>
              {keepLabel}: {keepFeasible ? "both teams cover five roles" : keep.c9Composition.explanations[0]}.
              {" "}{alternativeLabel}: {altFeasible ? "both teams cover five roles" : alternative.c9Composition.explanations[0]}.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Future coverage</dt>
            <dd>
              Joint coverage is {keep.joint.maxCoveredSlots}/{keep.joint.totalSlots} if {keepLabel.toLowerCase()}, and {alternative.joint.maxCoveredSlots}/{alternative.joint.totalSlots} if {alternativeLabel.toLowerCase()}.
              Coverage counts filled role slots. It does not measure how many independent answers remain.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Game 5 jungle</dt>
            <dd>{jungleLine(keep)}</dd>
            <dd>{jungleLine(alternative)}</dd>
            {distinguishingContest && keepJungle && altJungle ? (
              <dd>
                {championName(distinguishingContest)} remains a Game 5 jungle option only when {keepLabel.toLowerCase()}.
                {" "}The opponent pool can take {championName(distinguishingContest)}.
                {" "}{alternativeLabel} spends it in Game 1, so that later contest is no longer available.
              </dd>
            ) : null}
          </div>
          <div>
            <dt className="font-semibold text-ink">Why</dt>
            <dd>
              {keepFeasible && altFeasible
                ? "Both drafts are legal and role-feasible. The difference is later resilience, not a missing role in Game 1."
                : "A draft that cannot cover five roles is not treated as the stronger choice."}
              {" "}A feasible assignment is not a prediction that the lineup wins.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Assumptions</dt>
            <dd>
              Pools are {keep.poolSource === "coach-entered" ? "coach-entered" : keep.poolSource === "grid-player-observed" ? "local historical observations" : "labelled champion-role assumptions, not a roster"}.
              {reserveFuturePicks ? " Later planned picks are reserved for this comparison." : " Later planned picks stay optional."}
            </dd>
          </div>
        </dl>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {onApplyAlternative ? (
          <button
            type="button"
            disabled={!altFeasible || !alternative.applicable}
            onClick={onApplyAlternative}
            className="touch-target border border-cyan bg-cyan px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
          >
            Apply {alternativeLabel}
          </button>
        ) : null}
        {onUndo ? (
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
          >
            Undo last plan change
          </button>
        ) : null}
      </div>
    </section>
  );
}
