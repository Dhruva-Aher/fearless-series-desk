"use client";

import { championName } from "@/lib/data/champions";
import type { ScenarioResult } from "@/lib/scenario/simulate";
import { ChampionMark } from "./ChampionMark";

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
  const keepContested = keepJungle?.contestedChampionIds.length ?? 0;
  const altContested = altJungle?.contestedChampionIds.length ?? 0;

  return (
    <section className="border border-cyan/40 bg-surface-raised px-3 py-3" aria-labelledby="tradeoff-brief-heading">
      <p className="eyebrow">Series decision</p>
      <h3 id="tradeoff-brief-heading" className="mt-1 text-base font-semibold text-ink">
        {keepLabel} versus {alternativeLabel}
      </h3>
      {!complete ? (
        <p className="mt-2 text-xs text-warn">
          {keep.missingPrerequisite ?? alternative.missingPrerequisite ?? "Finish both legal drafts before reading a future consequence."}
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <JungleCard label={keepLabel} result={keep} />
            <JungleCard label={alternativeLabel} result={alternative} />
          </div>
          <p className="sr-only">{jungleLine(keep)}</p>
          <p className="sr-only">{jungleLine(alternative)}</p>
          <dl className="grid gap-2 text-xs text-muted sm:grid-cols-3">
            <div>
              <dt className="font-semibold text-ink">Game 1</dt>
              <dd>{keepFeasible && altFeasible ? "Both options cover five roles." : "One option cannot cover five roles."}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Game 5 contest</dt>
              <dd>
                {keepJungle && altJungle ? `${keepContested} contested if ${keepLabel.toLowerCase()}; ${altContested} if ${alternativeLabel.toLowerCase()}.` : "No later jungle comparison."}
                {distinguishingContest ? ` ${championName(distinguishingContest)} stays contestable only on the keep path.` : ""}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Assumption</dt>
              <dd>
                Hypothetical pools, not a Cloud9 conclusion. Contest is not a predicted opponent pick.
                {reserveFuturePicks ? " Later picks are reserved." : ""}
              </dd>
            </div>
          </dl>
        </div>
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

function JungleCard({ label, result }: { label: string; result: ScenarioResult }) {
  const jungle = result.terminalResilience?.roles.find((role) => role.role === "jungle");
  return (
    <div className="border border-line bg-surface px-3 py-2.5">
      <p className="text-sm font-semibold text-ink">{label}</p>
      <p className="mt-1 text-xs text-muted">
        {jungle ? `${jungle.optionCount} jungle option${jungle.optionCount === 1 ? "" : "s"}` : "No later game remains"}
        {jungle ? ` · ${jungle.contestedChampionIds.length} contested` : ""}
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {(jungle?.options ?? []).map((championId) => (
          <li key={championId} className="inline-flex items-center gap-1.5 border border-line px-2 py-1 text-xs text-ink">
            <ChampionMark championId={championId} />
            {championName(championId)}
            {jungle?.contestedChampionIds.includes(championId) ? <span className="font-semibold text-warn">contested</span> : <span className="text-ok">uncontested</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
