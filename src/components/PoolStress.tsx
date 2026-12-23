"use client";

import { championName } from "@/lib/data/champions";
import { poolDepthForChampion, type PoolStressLevel } from "@/lib/data/c9-pool";

const tone: Record<PoolStressLevel, string> = {
  main: "text-ok",
  pocket: "text-warn",
  none: "text-danger",
  unknown: "text-muted",
};

const label: Record<PoolStressLevel, string> = {
  main: "Main",
  pocket: "Pocket",
  none: "No owner",
  unknown: "Unknown",
};

const meaning: Record<PoolStressLevel, string> = {
  main: "Illustrative pool tag: Main (not live roster data).",
  pocket: "Illustrative pool tag: Pocket (not live roster data).",
  none: "No role is tagged for this champion in the illustrative pool.",
  unknown: "Champion is outside the illustrative pool.",
};

export function PoolStress({ plannedPicks }: { plannedPicks: string[] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-ink">
        Pool tags are hand-made for illustration. They are not live roster data.
      </p>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded-sm border border-[var(--line)] bg-white/80 px-3 py-2">
          <dt className="font-semibold text-ok">Main</dt>
          <dd className="text-muted">Tagged as a comfort pick.</dd>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-white/80 px-3 py-2">
          <dt className="font-semibold text-warn">Pocket</dt>
          <dd className="text-muted">Tagged as situational.</dd>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-white/80 px-3 py-2">
          <dt className="font-semibold text-danger">No owner</dt>
          <dd className="text-muted">Red flag before lock-in.</dd>
        </div>
      </dl>

      {plannedPicks.length === 0 ? (
        <p className="text-sm text-muted">
          Add C9 picks in the series plan to check whether the team can actually
          play them.
        </p>
      ) : (
        <ul className="space-y-2">
          {plannedPicks.map((id) => {
            const { level, owners } = poolDepthForChampion(id);
            return (
              <li
                key={id}
                className="flex flex-col gap-1 border-b border-[var(--line)] py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <span className="font-semibold">{championName(id)}</span>
                  <span className={`ml-2 text-xs font-semibold uppercase tracking-wide ${tone[level]}`}>
                    {label[level]}
                  </span>
                  <p className="text-xs text-muted">{meaning[level]}</p>
                </div>
                <span className="text-xs text-muted">
                  {owners.length === 0
                    ? "Red flag — nobody tagged"
                    : owners.map((o) => `${o.player} · ${o.depth}`).join(" · ")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
