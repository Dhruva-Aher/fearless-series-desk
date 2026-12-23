"use client";

import { championName } from "@/lib/data/champions";
import { poolDepthForChampion } from "@/lib/data/c9-pool";
import { getOpponent } from "@/lib/data/opponents";
import { confidenceFor } from "@/lib/insights/confidence";
import { buildSelfScout } from "@/lib/insights/selfScout";
import { buildWinImpact } from "@/lib/insights/winImpact";
import type { HistoricalDraft, SeriesState, TendencyPack, TendencyStat } from "@/lib/types";
import { pct } from "@/lib/format";

function statLine(rows: TendencyStat[]): string {
  if (rows.length === 0) return "nothing repeated yet";
  return rows
    .slice(0, 4)
    .map(
      (r) =>
        `${championName(r.championId)} ${r.count}/${r.sampleSize}${
          confidenceFor(r.count, r.sampleSize) === "low" ? " (low)" : ""
        }`,
    )
    .join(", ");
}

export function OnePager({
  state,
  pack,
  drafts,
}: {
  state: SeriesState;
  pack: TendencyPack;
  drafts: HistoricalDraft[];
}) {
  const opponent = getOpponent(state.opponentId);
  const impact = buildWinImpact(drafts);
  const scout = buildSelfScout(pack.opponentId, pack.patchFilter, drafts);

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

      <div className="mt-4 grid gap-6 md:grid-cols-2 print:mt-2 print:grid-cols-2 print:gap-4">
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

      <div className="mt-6 border-t border-[var(--line)] pt-3 print:mt-2 print:pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Draft calls (past counts, not predictions)
        </h3>
        {impact.rows.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            Not enough data yet ({impact.draftCount} drafts).
          </p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {impact.rows.map((row) => (
              <li key={row.id} className={row.lowConfidence ? "text-muted" : undefined}>
                {row.lowConfidence ? <span className="italic">Low confidence: </span> : null}
                <span className="font-semibold">{row.title}.</span> {row.detail}{" "}
                <span className="text-muted">
                  [{row.count}/{row.sampleSize} {row.basis}]
                </span>
                {row.caveat ? <span className="text-muted"> {row.caveat}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 border-t border-[var(--line)] pt-3 print:mt-2 print:pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          C9 self-scout: our patterns against this opponent only ({scout.draftCount} drafts)
        </h3>
        {scout.bans.length + scout.picks.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Not enough data yet.</p>
        ) : (
          <div className="mt-1 space-y-1 text-sm">
            {scout.lowConfidence ? <p className="italic">Low confidence: small sample.</p> : null}
            <p>
              <span className="text-muted">We often ban: </span>
              {statLine(scout.bans)}
            </p>
            <p>
              <span className="text-muted">We often pick: </span>
              {statLine(scout.picks)}
            </p>
            <p>
              <span className="text-muted">We pick early: </span>
              {statLine(scout.earlyPicks)}
            </p>
            <p>
              <span className="text-muted">More in Game 3+ than Game 1: </span>
              {scout.shifts === null
                ? `not enough data (${scout.game1Count} Game 1, ${scout.laterCount} Game 3+ drafts)`
                : scout.shifts.length === 0
                  ? `no repeated rise (${scout.game1Count} Game 1, ${scout.laterCount} Game 3+ drafts)`
                  : scout.shifts
                      .map(
                        (s) =>
                          `${championName(s.championId)} ${s.game1.count}/${s.game1.sampleSize} → ${s.later.count}/${s.later.sampleSize}${
                            s.lowConfidence ? " (low)" : ""
                          }`,
                      )
                      .join(", ")}
            </p>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-4 print:mt-2 print:grid print:grid-cols-3 print:gap-x-4 print:gap-y-1 print:space-y-0">
        <p className="text-sm text-muted print:col-span-3">
          [main], [pocket] and [none] are illustrative pool tags, not live roster data.
        </p>
        {state.games.map((g) => (
          <div key={g.gameIndex} className="border-t border-[var(--line)] pt-3 print:pt-1">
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

      <div className="mt-6 border-t border-[var(--line)] pt-3 print:mt-2 print:pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Spent watchlist
        </h3>
        <p className="mt-1 text-sm leading-relaxed">
          {state.spentChampions.length
            ? state.spentChampions.map(championName).join(" · ")
            : "None yet"}
        </p>
      </div>

      <div className="mt-4 print:mt-2">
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
