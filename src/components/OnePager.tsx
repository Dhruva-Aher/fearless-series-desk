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
import type { PlayerIntelligence } from "@/lib/insights/players";
import { analyzeRoleFeasibility, COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { illustrativeC9RolePools, observedRolePoolsFromProfiles } from "@/lib/scenario/simulate";
import { bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { analyzeGame5Outlook, formatGame5Outlook } from "@/lib/data/tradeoff-comparison";
import { stressTestPlan } from "@/lib/strategy/stress";
import { RIOT_LEGAL_BOILERPLATE } from "@/lib/data/ddragon";

const DEMO_OPEN_GAME5_NOTE = "Game 5 is left open so the tradeoff stays visible.";

function punctuate(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "none.";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function gameIsLocked(state: SeriesState, gameIndex: number): boolean {
  return (state.lockedGames ?? []).includes(gameIndex as SeriesState["activeGameIndex"]);
}

function reportWinCondition(state: SeriesState, game: SeriesState["games"][number]): string {
  const complete = game.plannedPicks.length === 5 && game.opponentPicks.length === 5;
  if (game.winCondition === DEMO_OPEN_GAME5_NOTE && (gameIsLocked(state, game.gameIndex) || complete)) {
    return gameIsLocked(state, game.gameIndex)
      ? "Game 5 is locked."
      : "Game 5 is complete and ready to lock.";
  }
  return game.winCondition;
}

function coachNoteText(game: SeriesState["games"][number]): string {
  return (game.notes ?? "").trim();
}

function continuationLines(state: SeriesState, game: SeriesState["games"][number]): string[] {
  const lines: string[] = [];
  const win = reportWinCondition(state, game).trim();
  const notes = coachNoteText(game);
  if (win.length > 140) lines.push(win);
  if (notes.length > 140) lines.push(notes);
  return lines;
}

function noteNeedsContinuation(state: SeriesState, game: SeriesState["games"][number]): boolean {
  return continuationLines(state, game).length > 0;
}

function shortNote(text: string): string {
  if (text.length <= 140) return text;
  return `${text.slice(0, 137).trim()}… Continued on the next page.`;
}

function printCoachSummary(state: SeriesState, game: SeriesState["games"][number]): string {
  const win = reportWinCondition(state, game).trim();
  const notes = coachNoteText(game);
  if (win && notes) return `${shortNote(win)} Notes: ${shortNote(notes)}`;
  return shortNote(win || notes || "none");
}

function seriesStatusLabel(state: SeriesState): string {
  const locked = state.lockedGames ?? [];
  if (locked.length === 0) return "No games locked";
  if (locked.length === state.games.length) return "Series locked";
  return `${locked.length} game${locked.length === 1 ? "" : "s"} locked`;
}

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
  suppressedMessage,
  playerIntelligence,
  exercisePools = false,
  stressPools,
  stressBudget = 1,
  stressResult,
  readinessNote = null,
  recommendation,
  recommendationDetail,
  sheetId = "series-one-pager",
}: {
  state: SeriesState;
  pack: TendencyPack;
  impact: WinImpact;
  scout: SelfScout;
  provenance: string;
  scope: string;
  patchFilter?: string | "all";
  suppressedMessage?: string;
  playerIntelligence?: PlayerIntelligence;
  exercisePools?: boolean;
  stressPools?: { c9: RolePools; opponent: RolePools | null };
  stressBudget?: 0 | 1 | 2;
  stressResult?: ReturnType<typeof stressTestPlan>;
  /** Which coach answers restricted the pools, if any. */
  readinessNote?: string | null;
  recommendation?: string;
  recommendationDetail?: string;
  sheetId?: string;
}) {
  const playerScope = playerIntelligence
    ? playerIntelligence.byPatch[patchFilter] ?? playerIntelligence.byPatch.all
    : undefined;
  const observedPools = playerScope ? observedRolePoolsFromProfiles(playerScope.c9Players) : null;
  const usesObservedPools = Boolean(observedPools && Object.values(observedPools).some((ids) => ids.length > 0));
  const committedGames = state.games.filter((game) =>
    (state.lockedGames ?? []).includes(game.gameIndex)
    || game.plannedPicks.length > 0
    || game.opponentPicks.length > 0,
  );
  const reportGameIndex = (committedGames.at(-1)?.gameIndex ?? 1) as SeriesState["activeGameIndex"];
  const activeGame = state.games.find((game) => game.gameIndex === reportGameIndex);
  const futureGames = Math.max(0, maxGames(state.format) - reportGameIndex);
  const exercise = exercisePools ? bo5TradeoffRolePools() : null;
  const planningPools = stressPools?.c9 ?? exercise?.c9 ?? (usesObservedPools && observedPools ? observedPools : illustrativeC9RolePools());
  const reservedPicks = state.games
    .filter((game) => !(state.lockedGames ?? []).includes(game.gameIndex))
    .flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]);
  const futurePool = analyzeRoleFeasibility({
    rolePools: planningPools,
    gamesRemaining: futureGames,
    unavailableChampionIds: spendChampions(state.spentChampions, reservedPicks),
  });
  const game5Outlook = exercise ? analyzeGame5Outlook(state) : null;
  const stress = stressResult ?? stressTestPlan(
    state,
    stressPools ?? { c9: planningPools, opponent: exercise?.opponent ?? null },
    stressBudget,
  );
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
      id={sheetId}
      className="one-pager section-anchor rise-in rounded-sm border border-line-strong bg-surface-raised p-4 shadow-[0_20px_60px_rgba(11,18,32,0.08)] sm:p-6"
      aria-labelledby={`${sheetId}-heading`}
    >
      <div className="print-summary hidden print:block">
        <h2 className="text-xl font-semibold">C9 vs {opponent?.name ?? state.opponentId}</h2>
        <p className="mt-1 text-sm">
          {state.format} Fearless · {pack.patchFilter === "all" ? "All patches" : `Patch ${pack.patchFilter}`} ·{" "}
          {suppressedMessage ? suppressedMessage : `${pack.matchCount} opponent games`} · {seriesStatusLabel(state)}.
          Historical counts are sample frequencies, not a prediction of the next draft.
        </p>
        {recommendation ? (
          <p className="mt-2 text-sm">
            Primary coaching recommendation: {punctuate(recommendation)}
            {recommendationDetail ? ` ${punctuate(recommendationDetail)}` : ""}
          </p>
        ) : null}
        <div className="print-summary-grid mt-3 grid grid-cols-2 gap-4">
          <div>
            <h3 className="text-sm font-semibold">Opponent tendencies</h3>
            <p className="mt-1 text-sm">Most banned: {topBans[0] ? `${championName(topBans[0].championId)} ${topBans[0].count}/${topBans[0].sampleSize}` : "no repeated ban"}.</p>
            <p className="text-sm">Most picked: {pack.topPicks[0] ? `${championName(pack.topPicks[0].championId)} ${pack.topPicks[0].count}/${pack.topPicks[0].sampleSize}` : "no repeated pick"}.</p>
            <p className="text-sm">Priority bans: {topBans.slice(0, 4).map((row) => `${championName(row.championId)} ${row.count}/${row.sampleSize}`).join(", ") || "none"}.</p>
            <p className="text-sm">Pick shortlist: {pack.topPicks.slice(0, 4).map((row) => `${championName(row.championId)} ${row.count}/${row.sampleSize}`).join(", ") || "none"}.</p>
            <h3 className="mt-3 text-sm font-semibold">Series constraints</h3>
            <p className="mt-1 text-sm">
              {game5Outlook
                ? formatGame5Outlook(game5Outlook)
                : futureGames === 0
                  ? "Final game of the series."
                  : `After locked games and planned picks through Game ${reportGameIndex}: ${futurePool.maxCoveredSlots}/${futurePool.totalSlots} later C9 role slots coverable${shortRoles.length ? `; short ${shortRoles.join(", ")}` : ""}.`}
            </p>
            <p className="mt-2 text-sm">Stress test: {stress.explanation}</p>
            {stress.witness ? <p className="mt-1 text-sm">Witness: {stress.witness.explanation}</p> : null}
            {(() => {
              const allRepairs = stress.candidateRepairs.length > 0 ? stress.candidateRepairs : stress.repairs;
              if (!allRepairs[0]) return null;
              return (
                <p className="mt-1 text-sm">
                  Repair: {allRepairs[0].explanation}
                  {allRepairs.length > 1 ? ` (+${allRepairs.length - 1} more candidate${allRepairs.length - 1 === 1 ? "" : "s"} across tested breaks)` : ""}
                </p>
              );
            })()}
            <p className="mt-1 text-sm">
              Valid evaluated {stress.testedDisruptions} · survived {stress.survivedDisruptions} · broke {stress.breakingDisruptionCount}
              {stress.opponentInfeasibleDisruptions > 0 ? ` · excluded ${stress.opponentInfeasibleDisruptions} opponent-infeasible` : ""}
              {stress.opponentFeasibilityScope === "unavailable" ? " · opponent pools unavailable" : ""}
              {stress.bounded ? " · bounded search, not exhaustive" : ""}. Scenario count, not a win probability.
            </p>
            {readinessNote ? <p className="mt-1 text-sm font-semibold">{readinessNote}</p> : null}
          </div>
          <div>
            <h3 className="text-sm font-semibold">Game-by-game plan</h3>
            <table className="mt-1.5 w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-line px-1 py-0.5 text-left">Game</th>
                  <th className="border border-line px-1 py-0.5 text-left">Bans</th>
                  <th className="border border-line px-1 py-0.5 text-left">C9</th>
                  <th className="border border-line px-1 py-0.5 text-left">Opponent</th>
                </tr>
              </thead>
              <tbody>
                {state.games.map((game) => (
                  <tr key={game.gameIndex}>
                    <td className="border border-line px-1 py-0.5">{game.gameIndex}</td>
                    <td className="border border-line px-1 py-0.5">{game.priorityBans.map(championName).join(", ") || "—"}</td>
                    <td className="border border-line px-1 py-0.5">{game.plannedPicks.map(championName).join(", ") || "—"}</td>
                    <td className="border border-line px-1 py-0.5">{game.opponentPicks.map(championName).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm">
              Spent: {state.spentChampions.length === 0 ? "none" : state.spentChampions.length <= 12 ? state.spentChampions.map(championName).join(", ") : `${state.spentChampions.length} champions spent`}.
            </p>
            <p className="mt-2 text-sm">
              Role coverage is unique-champion matching, not a win prediction.
              {exercisePools ? " Game 5 exercise pools are hypothetical." : " Pool tags are illustrative."}
              {playerIntelligence ? " Local player rows stay on the desk and are omitted from this sheet." : " Public report uses no player rows."}
            </p>
            <h3 className="mt-3 text-sm font-semibold">Coaching notes</h3>
            {state.games.map((game) => (
              <p key={game.gameIndex} className="text-sm">
                Game {game.gameIndex} ({gameIsLocked(state, game.gameIndex) ? "locked" : game.plannedPicks.length === 5 && game.opponentPicks.length === 5 ? "complete" : "open"}): {punctuate(printCoachSummary(state, game))}
              </p>
            ))}
          </div>
        </div>
        <p className="print-legal mt-3 text-[9pt] leading-snug">{RIOT_LEGAL_BOILERPLATE}</p>
        {state.games.some((game) => noteNeedsContinuation(state, game)) ? (
          <div className="print-continuation mt-4 break-before-page">
            <h3 className="text-sm font-semibold">Continuation · coaching notes</h3>
            {state.games.filter((game) => noteNeedsContinuation(state, game)).map((game) => (
              <p key={game.gameIndex} className="mt-1 text-[11pt]">
                Game {game.gameIndex}: {continuationLines(state, game).map((line) => punctuate(line)).join(" ")}
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between print:hidden">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent-text">
            Printable series sheet
          </p>
          <h2
            id={`${sheetId}-heading`}
            className="text-xl font-semibold tracking-tight sm:text-2xl"
          >
            vs {opponent?.name ?? state.opponentId}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {state.format} Fearless ·{" "}
            {pack.patchFilter === "all" ? "All patches" : `Patch ${pack.patchFilter}`} ·{" "}
            {suppressedMessage ? suppressedMessage : `${pack.matchCount} draft sample`}. Print or save this page for Discord or paper.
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
              {reportWinCondition(state, g) || "—"}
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
          Game {reportGameIndex} notes: {activeGame?.notes || "none"}. Win condition: {activeGame ? reportWinCondition(state, activeGame) || "none" : "none"}.
        </p>
        {game5Outlook ? (
          <p className="mt-1 text-sm">{formatGame5Outlook(game5Outlook)}</p>
        ) : null}
        <p className="mt-1 text-sm">Stress test: {stress.explanation}</p>
        <p className="mt-1 text-sm text-muted">{stress.searchCoverage}</p>
        {(() => {
          const allRepairs = stress.candidateRepairs.length > 0 ? stress.candidateRepairs : stress.repairs;
          if (!allRepairs[0]) return null;
          return (
            <p className="mt-1 text-sm">
              Repair: {allRepairs[0].explanation}
              {allRepairs.length > 1 ? ` (+${allRepairs.length - 1} more candidate${allRepairs.length - 1 === 1 ? "" : "s"} across tested breaks)` : ""}
            </p>
          );
        })()}
      </div>

      <div className="mt-4 grid gap-4 border-t border-line pt-3 md:grid-cols-2 print:mt-2 print:grid-cols-2 print:gap-3 print:pt-1">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Future pool check after locked games and every unlocked game that already has picks (through Game {reportGameIndex})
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
              {playerIntelligence ? "No current-roster player rows in this scope." : "Public report uses no player rows. Role tags and coach-entered profiles are hypothetical, not a roster."}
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

      <p className="mt-4 text-xs leading-relaxed text-muted">{RIOT_LEGAL_BOILERPLATE}</p>
    </section>
  );
}
