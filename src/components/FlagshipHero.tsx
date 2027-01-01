"use client";

import { useMemo } from "react";
import { championName, registerChampionName } from "@/lib/data/champions";
import {
  createReserveResiliencePlan,
  RESERVE_RESILIENCE_ORIGINAL_ID,
  RESERVE_RESILIENCE_REPAIR_ID,
  reserveResilienceRolePools,
} from "@/lib/data/demo-plan";
import { stressTestPlan } from "@/lib/strategy/stress";
import { ChampionMark } from "./ChampionMark";

// The banner renders before opponent data, which otherwise supplies this name.
registerChampionName(RESERVE_RESILIENCE_REPAIR_ID, "Milio");

const either = new Intl.ListFormat("en", { type: "disjunction" });

/** The exercise's before/after, computed by the same solver the desk uses (never typed in). */
export function FlagshipHero({ onTry }: { onTry: () => void }) {
  const { before, after, threats } = useMemo(() => {
    const pools = reserveResilienceRolePools();
    const original = stressTestPlan(createReserveResiliencePlan(), pools, 1);
    return {
      before: original,
      after: stressTestPlan(createReserveResiliencePlan(RESERVE_RESILIENCE_REPAIR_ID), pools, 1),
      threats: original.breakingSets.flatMap((set) => set.disruptions.map((d) => championName(d.championId))),
    };
  }, []);
  const original = championName(RESERVE_RESILIENCE_ORIGINAL_ID);
  const repair = championName(RESERVE_RESILIENCE_REPAIR_ID);
  const rows = [
    ["Tested opponent responses", before.testedDisruptions, after.testedDisruptions],
    ["Leave no legal Game 5 lineup", before.breakingDisruptionCount, after.breakingDisruptionCount],
    ["Survived", before.survivedDisruptions, after.survivedDisruptions],
  ] as const;

  return (
    <article className="border-2 border-cyan bg-surface-raised px-4 py-4" aria-labelledby="flagship-heading">
      <p className="eyebrow text-cyan-ink">Hypothetical coaching exercise · Not Cloud9 or opponent data</p>
      <h2 id="flagship-heading" className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
        Your Game 1 pick could cost you Game 5.
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-ink">
        Spend {original} in Game 1 and a single Game 5 ban on {either.format(threats)} leaves no legal lineup.
        Pick {repair} instead. That holds only if your support can also play {championName("bard")}.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <table className="w-full max-w-md border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-muted">
              <th scope="col" className="border-b border-line py-1 text-left font-semibold">
                <span className="sr-only">Measure</span>
              </th>
              {[RESERVE_RESILIENCE_ORIGINAL_ID, RESERVE_RESILIENCE_REPAIR_ID].map((id) => (
                <th key={id} scope="col" className="border-b border-line px-2 py-1 text-right font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <ChampionMark championId={id} size="sm" />
                    {championName(id)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, was, now]) => (
              <tr key={label}>
                <th scope="row" className="border-b border-line py-1 text-left font-normal text-muted">{label}</th>
                <td className="border-b border-line px-2 py-1 text-right font-semibold text-ink">{was}</td>
                <td className="border-b border-line px-2 py-1 text-right font-semibold text-cyan-ink">{now}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="touch-target bg-cyan px-4 py-2 text-sm font-semibold text-paper" onClick={onTry}>
          See how a Game 1 pick changes Game 5
        </button>
      </div>
    </article>
  );
}
