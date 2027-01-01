"use client";

import { championName } from "@/lib/data/champions";
import {
  readinessVerdict,
  type Readiness,
  type ReadinessCheck,
  type ReadinessRecord,
  type ReadinessVerdict,
} from "@/lib/coaching/readiness";

const OPTIONS: { value: Readiness; label: string }[] = [
  { value: "ready", label: "Stage-ready" },
  { value: "practice", label: "Needs practice" },
  { value: "unplayable", label: "Can’t play" },
];

const VERDICT: Record<ReadinessVerdict, string> = {
  unchecked: "Not checked yet. The lineup counts above assume your players can play these.",
  ready: "You marked this change as playable now.",
  practice: "Practice before adopting: the lineup counts hold only once these are match-ready.",
  unplayable: "Don’t adopt this change: you marked a champion it depends on as unplayable.",
};

export function RepairReadiness({
  checks,
  record,
  onChange,
}: {
  checks: ReadinessCheck[];
  record: ReadinessRecord;
  onChange: (next: ReadinessRecord) => void;
}) {
  const verdict = readinessVerdict(checks, record);
  return (
    <fieldset className="mt-3 border border-line px-3 py-2">
      <legend className="px-1 text-xs font-semibold text-ink">Can your players actually do this?</legend>
      <ul className="grid gap-1.5 lg:grid-cols-2">
        {checks.map((check) => {
          const name = `${championName(check.championId)}, ${check.role}`;
          return (
            <li key={check.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="min-w-[12rem] text-ink">
                <span className="font-semibold">{name}</span>
                <span className="text-muted"> · {check.use === "swap-in" ? "picked instead" : "held for later"}</span>
              </span>
              <span role="group" aria-label={`Readiness for ${name}`} className="flex flex-wrap gap-1">
                {OPTIONS.map((option) => {
                  const active = record[check.key] === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      className={`touch-target border px-2 py-0.5 ${active ? "border-cyan bg-cyan/10 font-semibold text-cyan-ink" : "border-line-strong text-ink"}`}
                      onClick={() => {
                        const next = { ...record };
                        if (active) delete next[check.key];
                        else next[check.key] = option.value;
                        onChange(next);
                      }}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 text-xs font-semibold text-ink" role="status">{VERDICT[verdict]}</p>
      <p className="mt-0.5 text-xs text-muted">Your own assessment, stored in this browser. Not match history and not a roster record.</p>
    </fieldset>
  );
}
