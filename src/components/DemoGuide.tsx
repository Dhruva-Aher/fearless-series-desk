"use client";

import type { SeriesState } from "@/lib/types";

const STEPS = [
  "Prepare for the opponent and read the historical sample.",
  "Inspect a champion tendency and its count.",
  "Compare the Game 1 Sejuani and Kindred compositions.",
  "Read the Game 5 jungle options each choice leaves.",
  "Apply Kindred, or keep Sejuani, then undo if needed.",
  "Lock Games 1–4 and inspect the Game 5 board.",
  "Print the coaching report.",
] as const;

export function DemoGuide({
  state,
  appliedKindred,
  onExit,
  onOpenOverview,
  onOpenScouting,
  onOpenWhatIf,
  onOpenDraft,
  onOpenReport,
}: {
  state: SeriesState;
  appliedKindred: boolean;
  onExit: () => void;
  onOpenOverview: () => void;
  onOpenScouting: () => void;
  onOpenWhatIf: () => void;
  onOpenDraft: () => void;
  onOpenReport: () => void;
}) {
  const locked = state.lockedGames ?? [];
  const activeStep = locked.includes(5)
    ? 6
    : locked.includes(1)
      ? 5
      : appliedKindred
        ? 4
        : 2;
  const actions = [
    { label: "Overview", onClick: onOpenOverview },
    { label: "Scouting", onClick: onOpenScouting },
    { label: "What-if", onClick: onOpenWhatIf },
    { label: "Draft", onClick: onOpenDraft },
    { label: "Report", onClick: onOpenReport },
  ];

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-2">
      <details className="min-w-0 flex-1 border border-line bg-surface px-3 py-2" aria-label="Optional coaching demonstration">
      <summary className="touch-target cursor-pointer text-sm font-semibold text-ink">
        Optional guide · step {activeStep + 1} of {STEPS.length}
      </summary>
      <p className="mt-2 max-w-3xl text-sm text-ink">
        Coaching objective: decide whether spending Kindred in Game 1 changes the Game 5 jungle problem. The pools are hypothetical.
      </p>
      <ol className="mt-2 grid gap-1 text-xs text-muted sm:grid-cols-2">
        {STEPS.map((step, index) => (
          <li key={step} className={index === activeStep ? "font-semibold text-ink" : undefined}>
            {index + 1}. {step}
          </li>
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="touch-target border border-line-strong px-2 py-1 text-xs font-semibold text-ink"
            onClick={action.onClick}
          >
            {action.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">
        Current step: {STEPS[activeStep]} The guide is optional. Every control on the desk remains available.
      </p>
      </details>
      <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink" onClick={onExit}>
        Exit demonstration
      </button>
    </div>
  );
}
