"use client";

import { championName } from "@/lib/data/champions";
import type { ScenarioResult } from "@/lib/scenario/simulate";

function gameFiveSlots(result: ScenarioResult) {
  const last = result.joint.futureGameIndexes.at(-1);
  if (!last) return [];
  return result.joint.assignments.filter((row) => row.gameIndex === last && row.team === "c9");
}

export function TradeoffBrief({
  keep,
  alternative,
  keepLabel,
  alternativeLabel,
  reserveFuturePicks,
}: {
  keep: ScenarioResult;
  alternative: ScenarioResult;
  keepLabel: string;
  alternativeLabel: string;
  reserveFuturePicks: boolean;
}) {
  const lastGame = keep.joint.futureGameIndexes.at(-1);
  const keepSlots = gameFiveSlots(keep);
  const altSlots = gameFiveSlots(alternative);
  const lostRoles = keepSlots
    .filter((slot) => !altSlots.some((other) => other.role === slot.role))
    .map((slot) => slot.role);
  const restored = altSlots.filter((slot) => !keepSlots.some((other) => other.role === slot.role));
  const complete = keep.projection === "complete" && alternative.projection === "complete";

  return (
    <section className="rounded-md border border-cyan/40 bg-surface-raised px-3 py-3" aria-labelledby="tradeoff-brief-heading">
        <p className="eyebrow">Current decision · hypothetical exercise when illustrative pools are selected</p>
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
            <dt className="font-semibold text-ink">Future consequence</dt>
            <dd>
              Joint coverage {keep.joint.maxCoveredSlots}/{keep.joint.totalSlots} if {keepLabel.toLowerCase()}, and{" "}
              {alternative.joint.maxCoveredSlots}/{alternative.joint.totalSlots} if {alternativeLabel.toLowerCase()}.
              {lastGame
                ? ` Game ${lastGame} C9 assignments: ${keepSlots.length} under the first choice, ${altSlots.length} under the second.`
                : " No later game remains."}
              {lostRoles.length > 0
                ? ` Game ${lastGame} loses the ${lostRoles.join(", ")} assignment that the first choice still covers.`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Why</dt>
            <dd>{alternative.joint.explanations[0] ?? keep.joint.explanations[0]}</dd>
            {alternative.consumedChampionIds.length > 0 ? (
              <dd>Consumed: {alternative.consumedChampionIds.map(championName).join(", ")}.</dd>
            ) : null}
            {alternative.releasedChampionIds.length > 0 ? (
              <dd>Released: {alternative.releasedChampionIds.map(championName).join(", ")}.</dd>
            ) : null}
          </div>
          <div>
            <dt className="font-semibold text-ink">Alternative</dt>
            <dd>
              {restored.length > 0
                ? `${alternativeLabel} restores ${restored.map((slot) => `${slot.role} (${championName(slot.championId)})`).join(", ")} in Game ${lastGame}.`
                : `${alternativeLabel} changes joint coverage by ${alternative.joint.maxCoveredSlots - keep.joint.maxCoveredSlots}.`}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Assumptions</dt>
            <dd>
              Pools are {keep.poolSource === "coach-entered" ? "coach-entered" : keep.poolSource === "grid-player-observed" ? "local historical observations" : "illustrative champion-role tags, not a roster"}.
              {reserveFuturePicks
                ? " Later planned picks are reserved for this comparison."
                : " Later planned picks stay optional and are not treated as locked."}
              {" "}A feasible assignment is not a prediction of either team.
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
