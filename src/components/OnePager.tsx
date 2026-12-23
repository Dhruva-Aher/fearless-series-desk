"use client";

import { championName } from "@/lib/data/champions";
import { poolDepthForChampion } from "@/lib/data/c9-pool";
import { getOpponent } from "@/lib/data/opponents";
import type { SeriesState, TendencyPack } from "@/lib/types";
import { pct } from "@/lib/format";

export function OnePager({
  state,
  pack,
}: {
  state: SeriesState;
  pack: TendencyPack;
}) {
  const opponent = getOpponent(state.opponentId);

  return (
    <section
      id="series-one-pager"
      className="one-pager section-anchor rise-in rounded-sm border border-[var(--line-strong)] bg-white p-4 shadow-[0_20px_60px_rgba(11,18,32,0.08)] sm:p-6"
      aria-labelledby="one-pager-heading"
    >
      <div className="flex flex-col gap-4 border-b border-[var(--line)] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent-text">
            Step 4 · Printable series sheet
          </p>
          <h2
            id="one-pager-heading"
            className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight sm:text-3xl"
          >
            vs {opponent?.name ?? state.opponentId}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {state.format} Fearless ·{" "}
            {pack.patchFilter === "all" ? "All patches" : `Patch ${pack.patchFilter}`} ·{" "}
            {pack.matchCount} draft sample. Print or save this page for Discord or paper.
          </p>
        </div>
        <button
          type="button"
          className="no-print touch-target rounded-sm border border-ink px-3 py-2 text-sm font-semibold hover:bg-ink hover:text-white"
          onClick={() => window.print()}
        >
          Export / Print
        </button>
      </div>

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            They often ban
          </h3>
          {pack.topBans.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No ban sample yet.</p>
          ) : (
            <ol className="mt-2 space-y-1 text-sm">
              {pack.topBans.slice(0, 5).map((row) => (
                <li key={row.championId}>
                  {championName(row.championId)}{" "}
                  <span className="text-muted">
                    ({pct(row.rate)}, n={row.sampleSize})
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Expected answers / blinds
          </h3>
          {pack.blindPriorities.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No early-pick sample yet.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {pack.blindPriorities.slice(0, 4).map((row) => (
                <li key={row.championId}>
                  {championName(row.championId)}{" "}
                  <span className="text-muted">
                    blind/early {pct(row.rate)} (n={row.sampleSize})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {state.games.map((g) => (
          <div key={g.gameIndex} className="border-t border-[var(--line)] pt-3">
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">
              Game {g.gameIndex}
            </h3>
            <p className="text-sm">
              <span className="text-muted">Bans: </span>
              {g.priorityBans.length
                ? g.priorityBans.map(championName).join(", ")
                : "—"}
            </p>
            <p className="text-sm">
              <span className="text-muted">C9 picks: </span>
              {g.plannedPicks.length
                ? g.plannedPicks
                    .map((id) => {
                      const depth = poolDepthForChampion(id).level;
                      return `${championName(id)} [${depth}]`;
                    })
                    .join(", ")
                : "—"}
            </p>
            <p className="text-sm">
              <span className="text-muted">Their picks: </span>
              {g.opponentPicks.length
                ? g.opponentPicks.map(championName).join(", ")
                : "—"}
            </p>
            <p className="text-sm">
              <span className="text-muted">Win condition: </span>
              {g.winCondition || "—"}
            </p>
            {g.branchIfDenied.length > 0 ? (
              <p className="text-sm">
                <span className="text-muted">Branches: </span>
                {g.branchIfDenied
                  .map(
                    (b) =>
                      `${championName(b.denied)} → ${championName(b.replaceWith)}`,
                  )
                  .join("; ")}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <div className="mt-6 border-t border-[var(--line)] pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Spent watchlist
        </h3>
        <p className="mt-1 text-sm leading-relaxed">
          {state.spentChampions.length
            ? state.spentChampions.map(championName).join(" · ")
            : "None yet"}
        </p>
      </div>

      <div className="mt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Fearless shift notes
        </h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {pack.gameIndexShiftNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
