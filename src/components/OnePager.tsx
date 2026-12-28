"use client";

import { championName } from "@/lib/data/champions";
import { poolDepthForChampion } from "@/lib/data/c9-pool";
import { getOpponent } from "@/lib/data/opponents";
import { confidenceFor } from "@/lib/insights/confidence";
import type { SelfScout } from "@/lib/insights/selfScout";
import { buildTendencyShifts } from "@/lib/insights/tendencyShifts";
import type { WinImpact } from "@/lib/insights/winImpact";
import type { SeriesState, TendencyPack, TendencyStat } from "@/lib/types";
import { pct } from "@/lib/format";
import { maxGames, spendChampions } from "@/lib/fearless/engine";
import { isGameLocked } from "@/lib/fearless/locks";
import type { PlayerIntelligence } from "@/lib/insights/players";
import { analyzeRoleFeasibility, COMPETITIVE_ROLES } from "@/lib/scenario/feasibility";
import { illustrativeC9RolePools, observedRolePoolsFromProfiles } from "@/lib/scenario/simulate";
import { bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { analyzeTerminalResilience } from "@/lib/draft/resilience";

function statLine(rows: TendencyStat[]): string {
  if (rows.length === 0) return "nothing repeated yet";
  return rows
    .slice(0, 4)
    .map(
      (r) =>
        `${championName(r.championId)} ${r.count}/${r.sampleSize}${
          confidenceFor(r.count, r.sampleSize) === "low" ? " (Low confidence)" : ""
        }`,
    )
    .join(", ");
}

export function OnePager({
  state,
  pack,
  impact,
  scout,
  provenance,
  scope,
  patchFilter = "all",
  playerIntelligence,
  exercisePools = false,
}: {
  state: SeriesState;
  pack: TendencyPack;
  impact: WinImpact;
  scout: SelfScout;
  provenance: string;
  scope: string;
  patchFilter?: string | "all";
  playerIntelligence?: PlayerIntelligence;
  exercisePools?: boolean;
}) {
  const playerScope = playerIntelligence
    ? playerIntelligence.byPatch[patchFilter] ?? playerIntelligence.byPatch.all
    : undefined;
  const observedPools = playerScope ? observedRolePoolsFromProfiles(playerScope.c9Players) : null;
  const usesObservedPools = Boolean(observedPools && Object.values(observedPools).some((ids) => ids.length > 0));
  const activeGame = state.games.find((game) => game.gameIndex === state.activeGameIndex);
  const futureGames = Math.max(0, maxGames(state.format) - state.activeGameIndex);
  const exercise = exercisePools ? bo5TradeoffRolePools() : null;
  const planningPools = exercise?.c9 ?? (usesObservedPools && observedPools ? observedPools : illustrativeC9RolePools());
  const futurePool = analyzeRoleFeasibility({
    rolePools: planningPools,
    gamesRemaining: futureGames,
    unavailableChampionIds: spendChampions(state.spentChampions, [
      ...(activeGame?.plannedPicks ?? []),
      ...(activeGame?.opponentPicks ?? []),
    ]),
  });
  const currentPicks = activeGame && !isGameLocked(state, activeGame.gameIndex)
    ? [...activeGame.plannedPicks, ...activeGame.opponentPicks]
    : [];
  const terminal = exercise
    ? analyzeTerminalResilience({
        gameIndex: 5,
        pools: exercise.c9,
        unavailableChampionIds: spendChampions(state.spentChampions, currentPicks),
        reservedChampionIds: state.games
          .filter((game) => game.gameIndex > state.activeGameIndex && game.gameIndex <= 5)
          .flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]),
        bannedChampionIds: state.games.find((game) => game.gameIndex === 5)?.priorityBans ?? [],
        opponentChampionIds: Object.values(exercise.opponent).flat(),
      })
    : null;
  const shortRoles = COMPETITIVE_ROLES.filter((role) => futurePool.perRole[role].shortage > 0);
  const tightestRoles = [...COMPETITIVE_ROLES]
    .sort((a, b) => futurePool.perRole[a].liveOptions.length - futurePool.perRole[b].liveOptions.length)
    .slice(0, 2);
  const opponentThreats = (playerScope?.opponentPlayers ?? []).filter((profile) => profile.currentRoster === true);
  const opponent = getOpponent(state.opponentId);
  const topBans = pack.topBans
    .filter((row) => confidenceFor(row.count, row.sampleSize) !== "hidden")
    .slice(0, 5);
  const blindPriorities = pack.blindPriorities
    .filter((row) => confidenceFor(row.count, row.sampleSize) !== "hidden")
    .slice(0, 4);
  const opponentShifts = buildTendencyShifts(pack.topPicks);

  return (
    <section
      id="series-one-pager"
      className="one-pager section-anchor rise-in rounded-sm border border-line-strong bg-surface-raised p-4 shadow-[0_20px_60px_rgba(11,18,32,0.08)] sm:p-6"
      aria-labelledby="one-pager-heading"
    >
      <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent-text">
            Printable series sheet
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
          <p className="mt-1 text-xs text-muted">{provenance}</p>
          <p className="mt-1 text-xs text-muted">{scope}</p>
          <p className="mt-1 text-xs text-muted">
            Scouting filter: {patchFilter === "all" ? "all patches" : `patch ${patchFilter}`}. Pick/ban shortlists use the deployed opponent-history models; see the desk for their exact evidence scope.
          </p>
        </div>
        <button
          type="button"
          className="no-print touch-target rounded-sm border border-ink px-3 py-2 text-sm font-semibold transition-colors hover:border-cyan-deep hover:bg-cyan/10 active:bg-cyan/20"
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
          {topBans.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              {pack.topBans.length === 0 ? "No ban sample yet." : "No repeated ban sample yet."}
            </p>
          ) : (
            <ol className="mt-2 space-y-1 text-sm">
              {topBans.map((row) => {
                const low = confidenceFor(row.count, row.sampleSize) === "low";
                return (
                  <li key={row.championId}>
                    {championName(row.championId)}{" "}
                    <span className="text-muted">
                      ({row.count}/{row.sampleSize}, {pct(row.rate)})
                    </span>
                    {low ? (
                      <span className="ml-1 font-semibold text-warn">Low confidence</span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Expected answers / blinds
          </h3>
          {blindPriorities.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              {pack.blindPriorities.length === 0
                ? "No early-pick sample yet."
                : "No repeated early-pick sample yet."}
            </p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {blindPriorities.map((row) => {
                const low = confidenceFor(row.count, row.sampleSize) === "low";
                return (
                  <li key={row.championId}>
                    {championName(row.championId)}{" "}
                    <span className="text-muted">
                      blind/early {row.count}/{row.sampleSize} · {pct(row.rate)}
                    </span>
                    {low ? (
                      <span className="ml-1 font-semibold text-warn">Low confidence</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-line pt-3 print:mt-2 print:pt-1">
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

      <div className="mt-4 border-t border-line pt-3 print:mt-2 print:pt-1">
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
          {exercisePools
            ? "This sheet uses the Game 5 exercise pools. Those pools are hypothetical coaching assumptions, not the illustrative C9 tags and not a roster."
            : "[main], [pocket] and [none] are illustrative pool tags, not live roster data."}
        </p>
        {state.games.map((g) => (
          <div key={g.gameIndex} className="border-t border-line pt-3 print:pt-1">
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
                      return exercisePools ? championName(id) : `${championName(id)} [${depth}]`;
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

      <div className="mt-6 border-t border-line pt-3 print:mt-2 print:pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Spent watchlist
        </h3>
        <p className="mt-1 text-sm leading-relaxed">
          {state.spentChampions.length
            ? state.spentChampions.map(championName).join(" · ")
            : "None yet"}
        </p>
      </div>

      <div className="mt-4 border-t border-line pt-3 print:mt-2 print:pt-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Coaching assumptions</h3>
        <p className="mt-1 text-sm">
          Role coverage uses unique-champion matching. A champion fills one role and one game. Historical pick and ban counts are separate from this feasibility check and are not win probabilities.
        </p>
        <p className="mt-1 text-sm text-muted">
          Active Game {state.activeGameIndex} notes: {activeGame?.notes || "none"}. Win condition: {activeGame?.winCondition || "none"}.
        </p>
        {terminal ? (
          <p className="mt-1 text-sm">
            Game 5 jungle under the current reservations: {terminal.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}.
            {" "}{terminal.feasible ? `${terminal.uniqueAssignments} distinct five-role assignments remain.` : "The remaining exercise pools cannot cover five roles."}
          </p>
        ) : null}
      </div>

      <div className="mt-4 grid gap-4 border-t border-line pt-3 md:grid-cols-2 print:mt-2 print:grid-cols-2 print:gap-3 print:pt-1">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Future pool check (after Game {state.activeGameIndex})
          </h3>
          {futureGames === 0 ? (
            <p className="mt-1 text-sm text-muted">Final game of the series; no later role slots.</p>
          ) : (
            <p className="mt-1 text-sm">
              {futurePool.maxCoveredSlots}/{futurePool.totalSlots} C9 role slots coverable across {futureGames} later game{futureGames === 1 ? "" : "s"}
              {shortRoles.length > 0
                ? `; short: ${shortRoles.map((role) => `${role} ${futurePool.perRole[role].covered}/${futurePool.perRole[role].required}`).join(", ")}`
                : "; no role shortage"}
              . Tightest: {tightestRoles.map((role) => `${role} (${futurePool.perRole[role].liveOptions.length} live)`).join(", ")}.
              <span className="block text-xs text-muted">
                {exercisePools ? "Game 5 exercise pools, not roster data" : usesObservedPools ? "Observed local GRID role pools" : "Illustrative pools, not roster data"}; unique-champion matching, picks spent, bans not.
              </span>
            </p>
          )}
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Opponent player threats
          </h3>
          {opponentThreats.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              {playerIntelligence ? "No current-roster player rows in this scope." : "Player rows are local-only; not in the public snapshot."}
            </p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-sm">
              {opponentThreats.map((profile) => (
                <li key={profile.name}>
                  <span className="font-medium">{profile.name}</span>
                  <span className="text-muted">
                    {profile.primaryRole ? ` (${profile.primaryRole}, inferred)` : " (role unknown)"}:{" "}
                    {profile.champions.slice(0, 3).map((champion) => `${championName(champion.championId)} ${champion.games}/${profile.games}`).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-4 print:mt-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Fearless later-game shifts
        </h3>
        {opponentShifts.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            No pick rise meets the comparison threshold with enough sample evidence.
          </p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {opponentShifts.map((shift) => (
              <li key={shift.championId} className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{championName(shift.championId)} rises:</span>
                <span className="text-muted">
                  G1 {shift.game1.count}/{shift.game1.sampleSize} ({pct(shift.game1.rate)})
                  {" → "}
                  G3–5 {shift.later.count}/{shift.later.sampleSize} ({pct(shift.later.rate)})
                </span>
                {shift.lowConfidence ? (
                  <span className="text-xs font-semibold text-warn">Low confidence</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
