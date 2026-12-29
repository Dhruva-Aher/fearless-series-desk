"use client";

import type { SeriesState } from "@/lib/types";

const STEPS = [
  "Load the Game 5 tradeoff and read the original Game 1 decision.",
  "Inspect the Game 5 vulnerability and run the stress test.",
  "Preview a verified repair, or apply Kindred and compare the new Game 5 options.",
  "Change an opponent action if you want a different interference.",
  "Complete Game 5 and lock the series.",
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
  const game5 = state.games.find((game) => game.gameIndex === 5);
  const activeStep = locked.includes(5)
    ? 5
    : locked.includes(4)
      ? 4
      : locked.includes(1)
        ? 3
        : appliedKindred
          ? 2
          : 1;
  const deviated = Boolean(game5 && (game5.plannedPicks.length > 0 || game5.opponentPicks.length > 0) && !locked.includes(4));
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
        {deviated ? "The board changed outside the guide. Continue from the current series state." : `Current step: ${STEPS[activeStep]}`} The guide is optional.
      </p>
      </details>
      <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink" onClick={onExit}>
        Exit demonstration
      </button>
    </div>
  );
}
