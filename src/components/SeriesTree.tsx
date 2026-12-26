"use client";

import { useEffect, useState } from "react";
import {
  CHAMPIONS,
  championName,
  allChampionIds,
  registeredOnlyChampionIds,
} from "@/lib/data/champions";
import {
  availableChampionIds,
  isChampionAvailable,
  poolStressForPlan,
  updateGamePlan,
} from "@/lib/fearless/engine";
import { isGameLocked, lockGame, spentForGame } from "@/lib/fearless/locks";
import type { SeriesState } from "@/lib/types";

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"] as const;
const ROLE_LABEL: Record<(typeof ROLE_ORDER)[number], string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function SeriesTree({
  state,
  onChange,
}: {
  state: SeriesState;
  onChange: (next: SeriesState) => void;
}) {
  const active = state.games.find((g) => g.gameIndex === state.activeGameIndex)!;
  const locked = isGameLocked(state, active.gameIndex);
  const spentBefore = spentForGame(state, active.gameIndex);
  const collisions = [
    ...poolStressForPlan(active.plannedPicks, spentBefore),
    ...poolStressForPlan(active.opponentPicks, spentBefore),
  ];
  const remaining = availableChampionIds(allChampionIds(), state.spentChampions);
  const [lockError, setLockError] = useState<string | null>(null);

  function setActive(gameIndex: SeriesState["activeGameIndex"]) {
    setLockError(null);
    onChange({ ...state, activeGameIndex: gameIndex });
  }

  function toggleList(
    key: "plannedPicks" | "opponentPicks" | "priorityBans",
    championId: string,
    max: number,
  ) {
    const current = active[key];
    const exists = current.includes(championId);
    const next = exists
      ? current.filter((id) => id !== championId)
      : [...current, championId].slice(0, max);
    onChange(updateGamePlan(state, active.gameIndex, { [key]: next }));
  }

  function lockAndAdvance() {
    try {
      setLockError(null);
      onChange(lockGame(state, active.gameIndex));
    } catch (err) {
      setLockError(err instanceof Error ? err.message : "Fearless lock failed");
    }
  }

  return (
    <section
      id="series-tree"
      className="section-anchor rise-in space-y-4"
      aria-labelledby="series-tree-heading"
    >
      <header className="border-b border-[var(--line)] pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Step 2 · Series plan
        </p>
        <h2
          id="series-tree-heading"
          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight"
        >
          Fearless G1–G{state.format === "Bo3" ? 3 : 5}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
          Choose bans and picks for the active game. Locking a game spends{" "}
          <strong className="font-semibold text-ink">both sides&apos; picks</strong> for
          the rest of the series. Bans do not spend champions.{" "}
          {remaining.length} champions remain in the demo pool.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Series games">
        {state.games.map((g) => {
          const isActive = g.gameIndex === state.activeGameIndex;
          return (
            <button
              key={g.gameIndex}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="active-game-plan"
              id={`game-tab-${g.gameIndex}`}
              onClick={() => setActive(g.gameIndex)}
              className={`touch-target rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? "bg-ink text-white"
                  : "bg-white/80 text-ink hover:bg-cyan/10 active:bg-cyan/20"
              }`}
            >
              Game {g.gameIndex}
              {g.plannedPicks.length > 0 ? (
                <span className="ml-2 text-xs opacity-80">
                  {g.plannedPicks.length} C9 picks
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {state.spentChampions.length > 0 ? (
        <div className="rounded-sm border border-[var(--line)] bg-ink/[0.03] px-3 py-2">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
            Spent pool ({state.spentChampions.length}) — unavailable for later games
          </p>
          <p className="text-sm leading-relaxed">
            {state.spentChampions.map(championName).join(" · ")}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">No champions spent yet. The series opens on Game 1.</p>
      )}

      <div
        id="active-game-plan"
        role="tabpanel"
        aria-labelledby={`game-tab-${active.gameIndex}`}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <ChampionPicker
          title={`Game ${active.gameIndex} priority bans`}
          meaning="Bans stay available later. Pick up to 5."
          selected={active.priorityBans}
          spent={state.spentChampions}
          blockedBy={[...active.plannedPicks, ...active.opponentPicks]}
          allowSpent
          onToggle={(id) => toggleList("priorityBans", id, 5)}
        />
        <ChampionPicker
          title={`Game ${active.gameIndex} C9 picks`}
          meaning="These picks spend for both teams after lock. Max 5."
          selected={active.plannedPicks}
          spent={spentBefore}
          blockedBy={[...active.opponentPicks, ...active.priorityBans]}
          allowSpent={false}
          readOnly={locked}
          onToggle={(id) => toggleList("plannedPicks", id, 5)}
        />
        <ChampionPicker
          title={`Game ${active.gameIndex} opponent picks`}
          meaning="Their expected picks. Also spent after lock. Max 5."
          selected={active.opponentPicks}
          spent={spentBefore}
          blockedBy={[...active.plannedPicks, ...active.priorityBans]}
          allowSpent={false}
          readOnly={locked}
          onToggle={(id) => toggleList("opponentPicks", id, 5)}
        />
      </div>

      <label className="block space-y-1" htmlFor="win-condition">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          Win condition
        </span>
        <span className="block text-sm text-muted">
          How this game is supposed to play out if the draft holds.
        </span>
        <textarea
          id="win-condition"
          name="win-condition"
          className="min-h-24 w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm"
          value={active.winCondition}
          onChange={(e) =>
            onChange(
              updateGamePlan(state, active.gameIndex, {
                winCondition: e.target.value,
              }),
            )
          }
          placeholder="Deny their Xin blind, force weakside top, stack Herald fights…"
        />
      </label>

      <BranchEditor
        plan={active}
        onChange={(branchIfDenied) =>
          onChange(updateGamePlan(state, active.gameIndex, { branchIfDenied }))
        }
      />

      {collisions.length > 0 ? (
        <p className="text-sm font-medium text-danger" role="alert">
          Fearless collision: {Array.from(new Set(collisions)).map(championName).join(", ")} already spent.
        </p>
      ) : null}

      {lockError ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {lockError} Fix the picks, then lock again.
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={lockAndAdvance}
          disabled={locked || active.plannedPicks.length === 0}
          className="touch-target rounded-sm bg-cyan px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-cyan-deep hover:text-white active:bg-cyan-active active:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {locked
            ? `Game ${active.gameIndex} is locked`
            : `Lock Game ${active.gameIndex} picks and advance`}
        </button>
        <p className="text-sm text-muted">
          {locked
            ? "These picks are spent for the rest of the series."
            : "Spends C9 picks and their picks for the rest of the series. Disabled until at least one C9 pick is selected."}
        </p>
      </div>
    </section>
  );
}

function BranchEditor({
  plan,
  onChange,
}: {
  plan: SeriesState["games"][number];
  onChange: (next: SeriesState["games"][number]["branchIfDenied"]) => void;
}) {
  const [denied, setDenied] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const deniedOptions = plan.plannedPicks;

  useEffect(() => {
    setDenied("");
    setReplaceWith("");
  }, [plan.gameIndex]);

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-ink">Branch if denied</h3>
      <p className="text-sm text-muted">
        Backup plan if a key C9 pick is banned or already spent.
      </p>
      {plan.branchIfDenied.length === 0 ? (
        <p className="text-sm text-muted">No branches yet.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {plan.branchIfDenied.map((b) => (
            <li
              key={`${b.denied}-${b.replaceWith}`}
              className="flex flex-wrap items-center gap-2"
            >
              <span>
                If {championName(b.denied)} is gone, play {championName(b.replaceWith)}
              </span>
              <button
                type="button"
                className="touch-target text-sm text-ink underline"
                onClick={() =>
                  onChange(
                    plan.branchIfDenied.filter(
                      (row) =>
                        !(row.denied === b.denied && row.replaceWith === b.replaceWith),
                    ),
                  )
                }
              >
                Remove branch
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted">
          Denied pick
          <select
            className="touch-target rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={denied}
            onChange={(e) => setDenied(e.target.value)}
          >
            <option value="">Choose a planned C9 pick</option>
            {deniedOptions.map((id) => (
              <option key={id} value={id}>
                {championName(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted">
          Replace with
          <select
            className="touch-target rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={replaceWith}
            onChange={(e) => setReplaceWith(e.target.value)}
          >
            <option value="">Choose a backup champion</option>
            {CHAMPIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="touch-target self-end rounded-sm border border-ink px-3 py-2 text-sm font-semibold transition-colors hover:border-cyan-deep hover:bg-cyan/10 active:bg-cyan/20"
          onClick={() => {
            if (!denied || !replaceWith || denied === replaceWith) return;
            const exists = plan.branchIfDenied.some(
              (b) => b.denied === denied && b.replaceWith === replaceWith,
            );
            if (exists) return;
            onChange([...plan.branchIfDenied, { denied, replaceWith }]);
            setDenied("");
            setReplaceWith("");
          }}
        >
          Add branch
        </button>
      </div>
    </div>
  );
}

function ChampionPicker({
  title,
  meaning,
  selected,
  spent,
  blockedBy,
  allowSpent,
  readOnly = false,
  onToggle,
}: {
  title: string;
  meaning: string;
  selected: string[];
  spent: string[];
  blockedBy: string[];
  allowSpent: boolean;
  readOnly?: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mb-2 text-sm text-muted">{meaning}</p>
      <div className="space-y-3 rounded-sm border border-[var(--line)] bg-white/70 p-3">
        {ROLE_ORDER.map((role) => {
          const champs = CHAMPIONS.filter((c) => c.roles[0] === role);
          if (champs.length === 0) return null;
          return (
            <fieldset key={role} className="min-w-0">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
                {ROLE_LABEL[role]}
              </legend>
              <div className="flex flex-wrap gap-2">
                {champs.map((c) => {
                  const spentOut = !allowSpent && !isChampionAvailable(c.id, spent);
                  const taken = blockedBy.includes(c.id);
                  const unavailable = spentOut || taken;
                  const disabled = readOnly || unavailable;
                  const isOn = selected.includes(c.id);
                  const reason = spentOut
                    ? "spent"
                    : taken
                      ? "already chosen on the other side"
                      : isOn
                        ? "selected"
                        : readOnly
                          ? "game locked"
                          : "available";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={isOn}
                      aria-label={`${c.name}, ${reason}`}
                      onClick={() => onToggle(c.id)}
                      className={`touch-target rounded-sm px-3 py-2 text-sm font-medium transition-colors ${
                        unavailable
                          ? "cursor-not-allowed bg-ink/5 text-muted line-through opacity-60"
                          : isOn
                            ? "bg-ink text-white"
                            : readOnly
                              ? "cursor-not-allowed bg-paper text-muted opacity-60"
                              : "bg-paper text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        {(() => {
          // Real champions seen in the actual GRID data that aren't part of the
          // curated demo roster. Without this bucket, a recommendation could name
          // a champion (e.g. one only your scout data has seen) with no way to
          // ever select it here — exactly the scouting/planning mismatch found
          // during review.
          const extra = registeredOnlyChampionIds()
            .slice()
            .sort((a, b) => championName(a).localeCompare(championName(b)));
          if (extra.length === 0) return null;
          return (
            <fieldset className="min-w-0">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
                Other (seen in match data)
              </legend>
              <div className="flex flex-wrap gap-2">
                {extra.map((id) => {
                  const spentOut = !allowSpent && !isChampionAvailable(id, spent);
                  const taken = blockedBy.includes(id);
                  const unavailable = spentOut || taken;
                  const disabled = readOnly || unavailable;
                  const isOn = selected.includes(id);
                  const name = championName(id);
                  const reason = spentOut
                    ? "spent"
                    : taken
                      ? "already chosen on the other side"
                      : isOn
                        ? "selected"
                        : readOnly
                          ? "game locked"
                          : "available";
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={isOn}
                      aria-label={`${name}, ${reason}`}
                      onClick={() => onToggle(id)}
                      className={`touch-target rounded-sm px-3 py-2 text-sm font-medium transition-colors ${
                        unavailable
                          ? "cursor-not-allowed bg-ink/5 text-muted line-through opacity-60"
                          : isOn
                            ? "bg-ink text-white"
                            : readOnly
                              ? "cursor-not-allowed bg-paper text-muted opacity-60"
                              : "bg-paper text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20"
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })()}
      </div>
    </div>
  );
}
