"use client";

import { championName } from "@/lib/data/champions";
import type { ScenarioResult } from "@/lib/scenario/simulate";

function c9TerminalRoles(result: ScenarioResult) {
  return result.joint.terminalGame?.roles.filter((role) => role.team === "c9") ?? [];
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
  const keepRoles = c9TerminalRoles(keep);
  const altRoles = c9TerminalRoles(alternative);
  const necessarilyLost = keepRoles.filter((role) => !role.coverableInSomeMaximum);
  const restored = necessarilyLost.filter((role) =>
    altRoles.some((other) => other.role === role.role && other.coverableInSomeMaximum),
  );
  const maybeLost = keepRoles.filter((role) => role.coverable && !role.coveredInEveryMaximum && role.coverableInSomeMaximum);
  const complete = keep.projection === "complete" && alternative.projection === "complete";
  const coverageDelta = alternative.joint.maxCoveredSlots - keep.joint.maxCoveredSlots;

  return (
    <section className="rounded-md border border-cyan/40 bg-surface-raised px-3 py-3" aria-labelledby="tradeoff-brief-heading">
      <p className="eyebrow">Current decision · hypothetical exercise when labelled pools are selected</p>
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
            <dt className="font-semibold text-ink">Current decision</dt>
            <dd>
              {keepLabel} keeps {championName(keep.championId)} in the Game 1 plan.
              {" "}{alternativeLabel} is the compared substitution.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Future consequence</dt>
            <dd>
              Joint coverage {keep.joint.maxCoveredSlots}/{keep.joint.totalSlots} if {keepLabel.toLowerCase()}, and{" "}
              {alternative.joint.maxCoveredSlots}/{alternative.joint.totalSlots} if {alternativeLabel.toLowerCase()}.
              {lastGame && necessarilyLost.length > 0
                ? ` Game ${lastGame} C9 ${necessarilyLost.map((role) => role.role).join(", ")} cannot be covered in any maximum assignment if the later reserved picks stay in place.`
                : lastGame
                  ? ` Game ${lastGame} coverage across maximum assignments is ${keep.joint.terminalGame?.minCovered ?? 0}–${keep.joint.terminalGame?.maxCovered ?? 0} slots under the first choice.`
                  : " No later game remains."}
              {maybeLost.length > 0
                ? ` ${maybeLost.map((role) => role.role).join(", ")} may be left uncovered depending on which maximum assignment is chosen.`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Why</dt>
            <dd>{keep.joint.explanations.find((line) => line.includes("Game")) ?? keep.joint.explanations[0]}</dd>
            {alternative.releasedChampionIds.length > 0 ? (
              <dd>Released: {alternative.releasedChampionIds.map(championName).join(", ")}.</dd>
            ) : null}
            {alternative.consumedChampionIds.length > 0 ? (
              <dd>Consumed: {alternative.consumedChampionIds.map(championName).join(", ")}.</dd>
            ) : null}
            {keep.joint.reservationStatus === "satisfied" ? (
              <dd>Later planned picks are reserved, and those reservations are satisfied in both calculated assignments.</dd>
            ) : null}
            {keep.joint.criticalChampionIds.includes(keep.championId) ? (
              <dd>{championName(keep.championId)} is a critical remaining champion for the reserved future plan.</dd>
            ) : null}
          </div>
          <div>
            <dt className="font-semibold text-ink">Alternative</dt>
            <dd>
              {restored.length > 0
                ? `${alternativeLabel} restores Game ${lastGame} ${restored.map((role) => role.role).join(", ")} and changes joint coverage by ${coverageDelta}.`
                : `${alternativeLabel} changes joint coverage by ${coverageDelta}.`}
              {" "}A feasible assignment is not a prediction that the lineup wins.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Assumptions</dt>
            <dd>
              Pools are {keep.poolSource === "coach-entered" ? "coach-entered" : keep.poolSource === "grid-player-observed" ? "local historical observations" : "labelled champion-role assumptions, not a roster"}.
              {reserveFuturePicks
                ? " Later planned picks are reserved for this comparison."
                : " Later planned picks stay optional and are not treated as locked."}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
