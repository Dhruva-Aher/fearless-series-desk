import type { CompetitiveRole, GamePlan, SeriesState } from "@/lib/types";
import { CHAMPIONS, championName } from "@/lib/data/champions";
import { C9_POOL } from "@/lib/data/c9-pool";
import type { PlayerProfile } from "@/lib/insights/players";
import { isGameLocked, validateGamePlan, type PlanIssue } from "@/lib/fearless/locks";
import {
  championRestriction,
  maxGames,
  spendChampions,
  toggleGameChampion,
  type ChampionListKey,
  type ChampionRestriction,
} from "@/lib/fearless/engine";
import {
  analyzeRoleFeasibility,
  COMPETITIVE_ROLES,
  type RoleFeasibilityResult,
  type RolePools,
} from "./feasibility";

export type ScenarioAction = "use-now" | "preserve" | "opponent-takes" | "ban";
export type ScenarioPoolSource =
  | "grid-player-observed"
  | "coach-entered"
  | "illustrative-champion-roles";

export interface ScenarioInput {
  state: SeriesState;
  action: ScenarioAction;
  championId: string;
  c9RolePools: RolePools;
  opponentRolePools: RolePools;
  poolSource: ScenarioPoolSource;
}

export interface FuturePlanConflictChange {
  gameIndex: GamePlan["gameIndex"];
  before: PlanIssue[];
  after: PlanIssue[];
  added: PlanIssue[];
}

export interface ScenarioResult {
  action: ScenarioAction;
  championId: string;
  possible: boolean;
  reason: string | null;
  /** False when the branch is only a comparison (e.g. the target list is full). */
  applicable: boolean;
  note: string | null;
  changedPlan: boolean;
  poolSource: ScenarioPoolSource;
  assumptions: string[];
  hypotheticalState: SeriesState;
  futureGames: number;
  spentAfterCurrentGame: string[];
  baselineC9Feasibility: RoleFeasibilityResult;
  c9Feasibility: RoleFeasibilityResult;
  baselineOpponentFeasibility: RoleFeasibilityResult;
  opponentFeasibility: RoleFeasibilityResult;
  opponentObservedRemaining: Record<CompetitiveRole, string[]>;
  futurePlanConflicts: FuturePlanConflictChange[];
  invalidatedBackupBranches: PlanIssue[];
  bottleneckNotes: string[];
}

export interface ApplyScenarioResult {
  applied: boolean;
  state: SeriesState;
  reason: string | null;
}

const ACTION_LABELS: Record<ScenarioAction, string> = {
  "use-now": "C9 selects",
  preserve: "Preserve for later",
  "opponent-takes": "Opponent selects",
  ban: "Ban this game",
};

function restrictionKey(action: ScenarioAction): ChampionListKey {
  if (action === "use-now") return "plannedPicks";
  if (action === "opponent-takes") return "opponentPicks";
  return "priorityBans";
}

function restrictionMessage(restriction: ChampionRestriction, championId: string): string {
  switch (restriction.kind) {
    case "not-in-series":
      return "The active game is not present in the series plan.";
    case "locked":
      return "This game is locked; the hypothetical cannot be applied.";
    case "spent":
      return `${championName(championId)} was spent in an earlier game.`;
    case "banned":
      return `${championName(championId)} is already banned in this game.`;
    case "picked-by-c9":
      return `${championName(championId)} is already selected by C9 in this game.`;
    case "picked-by-opponent":
      return `${championName(championId)} is already selected by the opponent in this game.`;
    case "list-full":
      return `The current list is full (${restriction.current}/${restriction.max}).`;
    case "selected":
    case "available":
      return "";
  }
}

function actionAssumptions(action: ScenarioAction, championId: string): string[] {
  const name = championName(championId);
  switch (action) {
    case "use-now":
      return [`Assumes C9 selects ${name} in the active game.`];
    case "preserve":
      return [
        `Assumes neither side selects ${name} in the active game.`,
        "This is not a reservation: the opponent can still select it in a later game.",
      ];
    case "opponent-takes":
      return [`Assumes the opponent selects ${name}; this consumes it for both teams in later games.`];
    case "ban":
      return [`Assumes ${name} is banned in the active game; bans do not consume it for later games.`];
  }
}

function withoutChampionInGame(
  state: SeriesState,
  gameIndex: GamePlan["gameIndex"],
  championId: string,
): SeriesState {
  let next = state;
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) return state;
  for (const key of ["plannedPicks", "opponentPicks", "priorityBans"] as const) {
    if (game[key].includes(championId)) next = toggleGameChampion(next, gameIndex, key, championId);
  }
  return next;
}

/**
 * Every branch starts from the same base: the current plan with this champion
 * removed from the active game's picks and bans. The branch then adds it to
 * the relevant list (or leaves it out for "preserve") using engine rules.
 */
interface ScenarioSetResult {
  state: SeriesState;
  reason: string | null;
  comparisonOnlySpent?: string;
  note?: string;
}

function setForScenario(input: ScenarioInput): ScenarioSetResult {
  const { state, action, championId } = input;
  const gameIndex = state.activeGameIndex;
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) return { state, reason: "The active game is not part of this series." };
  if (isGameLocked(state, gameIndex)) return { state, reason: `Game ${gameIndex} is locked.` };
  if (!championId) return { state, reason: "Choose a champion to compare." };
  if (state.spentChampions.includes(championId)) {
    return { state, reason: `${championName(championId)} was spent in an earlier game.` };
  }

  const base = withoutChampionInGame(state, gameIndex, championId);
  if (action === "preserve") return { state: base, reason: null };

  const key = restrictionKey(action);
  const restriction = championRestriction(base, gameIndex, key, championId);
  if (restriction.kind === "list-full") {
    // The future effect depends only on what is spent: a pick spends it for
    // both teams, a ban spends nothing. Compare without editing the full list.
    const listName = key === "plannedPicks" ? "C9 picks" : key === "opponentPicks" ? "opponent picks" : "priority bans";
    return {
      state: base,
      reason: null,
      comparisonOnlySpent: key === "priorityBans" ? undefined : championId,
      note: `Comparison only: ${listName} are full (${restriction.current}/${restriction.max}); remove one there to apply.`,
    };
  }
  if (restriction.kind !== "available") {
    return { state, reason: restrictionMessage(restriction, championId) };
  }
  return { state: toggleGameChampion(base, gameIndex, key, championId), reason: null };
}

function sameGameLists(a: SeriesState, b: SeriesState, gameIndex: GamePlan["gameIndex"]): boolean {
  const left = a.games.find((game) => game.gameIndex === gameIndex);
  const right = b.games.find((game) => game.gameIndex === gameIndex);
  if (!left || !right) return left === right;
  return (["plannedPicks", "opponentPicks", "priorityBans"] as const).every((key) => {
    const l = new Set(left[key]);
    const r = new Set(right[key]);
    return l.size === r.size && [...l].every((id) => r.has(id));
  });
}

function picksAfter(state: SeriesState, gameIndex: GamePlan["gameIndex"]): string[] {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) return state.spentChampions;
  return spendChampions(state.spentChampions, [...game.plannedPicks, ...game.opponentPicks]);
}

function projectCurrentGameAsLocked(
  state: SeriesState,
  gameIndex: GamePlan["gameIndex"],
): SeriesState {
  return {
    ...state,
    spentChampions: picksAfter(state, gameIndex),
    lockedGames: Array.from(new Set([...(state.lockedGames ?? []), gameIndex])),
  };
}

function futureIssues(state: SeriesState): Map<number, PlanIssue[]> {
  const issues = new Map<number, PlanIssue[]>();
  for (const game of state.games) {
    if (game.gameIndex <= state.activeGameIndex) continue;
    issues.set(
      game.gameIndex,
      validateGamePlan(state, game.gameIndex).filter((issue) => issue.kind !== "incomplete"),
    );
  }
  return issues;
}

function issueKey(issue: PlanIssue): string {
  return `${issue.kind}:${issue.championId ?? ""}:${issue.message}`;
}

function conflictChanges(
  beforeState: SeriesState,
  afterState: SeriesState,
): FuturePlanConflictChange[] {
  const before = futureIssues(beforeState);
  const after = futureIssues(afterState);
  return Array.from(after, ([gameIndex, afterIssues]) => {
    const beforeIssues = before.get(gameIndex) ?? [];
    const beforeKeys = new Set(beforeIssues.map(issueKey));
    return {
      gameIndex: gameIndex as GamePlan["gameIndex"],
      before: beforeIssues,
      after: afterIssues,
      added: afterIssues.filter((issue) => !beforeKeys.has(issueKey(issue))),
    };
  });
}

function liveOptions(
  rolePools: RolePools,
  spent: string[],
): Record<CompetitiveRole, string[]> {
  const spentSet = new Set(spent);
  return Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [
      role,
      Array.from(new Set(rolePools[role] ?? []))
        .filter((championId) => !spentSet.has(championId))
        .sort((a, b) => a.localeCompare(b)),
    ]),
  ) as Record<CompetitiveRole, string[]>;
}

function bottleneckNotes(
  feasibility: RoleFeasibilityResult,
  action: ScenarioAction,
): string[] {
  return COMPETITIVE_ROLES.flatMap((role) => {
    const { required, covered, shortage, liveOptions: options } = feasibility.perRole[role];
    if (shortage <= 0) return [];
    const roleLabel = role === "bot" ? "bot/ADC" : role;
    return [
      `${ACTION_LABELS[action]} leaves ${roleLabel} short by ${shortage} observed option${shortage === 1 ? "" : "s"} across ${required} future game${required === 1 ? "" : "s"} (${covered}/${required} role slots coverable; ${options.length} live picks in the sample).`,
    ];
  });
}

export function simulateChampionScenario(input: ScenarioInput): ScenarioResult {
  const { state, action, championId, c9RolePools, opponentRolePools, poolSource } = input;
  const result = setForScenario(input);
  const possible = result.reason === null;
  const gameIndex = state.activeGameIndex;
  const futureGames = Math.max(0, maxGames(state.format) - gameIndex);
  const beforeProjected = projectCurrentGameAsLocked(state, gameIndex);
  const projected = projectCurrentGameAsLocked(result.state, gameIndex);
  const afterProjected = result.comparisonOnlySpent
    ? { ...projected, spentChampions: spendChampions(projected.spentChampions, [result.comparisonOnlySpent]) }
    : projected;
  const baselineSpent = beforeProjected.spentChampions;
  const spentAfterCurrentGame = afterProjected.spentChampions;
  const baselineC9Feasibility = analyzeRoleFeasibility({
    rolePools: c9RolePools,
    gamesRemaining: futureGames,
    unavailableChampionIds: baselineSpent,
  });
  const c9Feasibility = analyzeRoleFeasibility({
    rolePools: c9RolePools,
    gamesRemaining: futureGames,
    unavailableChampionIds: spentAfterCurrentGame,
  });
  const baselineOpponentFeasibility = analyzeRoleFeasibility({
    rolePools: opponentRolePools,
    gamesRemaining: futureGames,
    unavailableChampionIds: baselineSpent,
  });
  const opponentFeasibility = analyzeRoleFeasibility({
    rolePools: opponentRolePools,
    gamesRemaining: futureGames,
    unavailableChampionIds: spentAfterCurrentGame,
  });
  const futurePlanConflicts = conflictChanges(beforeProjected, afterProjected);

  return {
    action,
    championId,
    possible,
    reason: result.reason,
    applicable: possible && !result.note,
    note: result.note ?? null,
    changedPlan: !result.note && !sameGameLists(result.state, state, gameIndex),
    poolSource,
    assumptions: actionAssumptions(action, championId),
    hypotheticalState: result.state,
    futureGames,
    spentAfterCurrentGame,
    baselineC9Feasibility,
    c9Feasibility,
    baselineOpponentFeasibility,
    opponentFeasibility,
    opponentObservedRemaining: liveOptions(opponentRolePools, spentAfterCurrentGame),
    futurePlanConflicts,
    invalidatedBackupBranches: futurePlanConflicts.flatMap((conflict) =>
      conflict.added.filter((issue) => issue.kind === "invalid-branch"),
    ),
    bottleneckNotes: bottleneckNotes(c9Feasibility, action),
  };
}

/** Recompute from the latest state before committing; the caller must confirm first. */
export function applyChampionScenario(input: ScenarioInput): ApplyScenarioResult {
  const scenario = simulateChampionScenario(input);
  if (!scenario.possible) return { applied: false, state: input.state, reason: scenario.reason };
  if (!scenario.applicable) return { applied: false, state: input.state, reason: scenario.note };
  if (!scenario.changedPlan) {
    return { applied: false, state: input.state, reason: "This scenario makes no change to the active plan." };
  }
  return { applied: true, state: scenario.hypotheticalState, reason: null };
}

/** Make pools from observed role/player/champion rows for the latest five-player roster. */
export function observedRolePoolsFromProfiles(
  profiles: PlayerProfile[],
  minimumGames = 1,
): RolePools {
  const pools: Record<CompetitiveRole, string[]> = {
    top: [],
    jungle: [],
    mid: [],
    bot: [],
    support: [],
  };
  for (const profile of profiles) {
    if (profile.currentRoster !== true) continue;
    for (const champion of profile.champions) {
      for (const evidence of champion.roleEvidence) {
        if (evidence.games >= Math.max(1, minimumGames)) pools[evidence.role].push(champion.championId);
      }
    }
  }
  return {
    top: Array.from(new Set(pools.top)).sort((a, b) => a.localeCompare(b)),
    jungle: Array.from(new Set(pools.jungle)).sort((a, b) => a.localeCompare(b)),
    mid: Array.from(new Set(pools.mid)).sort((a, b) => a.localeCompare(b)),
    bot: Array.from(new Set(pools.bot)).sort((a, b) => a.localeCompare(b)),
    support: Array.from(new Set(pools.support)).sort((a, b) => a.localeCompare(b)),
  };
}
/** Hand-made illustrative C9 pool (main + pocket tags). Not a roster claim. */
export function illustrativeC9RolePools(): RolePools {
  const pools: Record<CompetitiveRole, string[]> = { top: [], jungle: [], mid: [], bot: [], support: [] };
  for (const entry of C9_POOL) {
    pools[entry.role].push(...Object.keys(entry.champions));
  }
  return {
    top: Array.from(new Set(pools.top)).sort(),
    jungle: Array.from(new Set(pools.jungle)).sort(),
    mid: Array.from(new Set(pools.mid)).sort(),
    bot: Array.from(new Set(pools.bot)).sort(),
    support: Array.from(new Set(pools.support)).sort(),
  };
}

/**
 * Opponent fallback when player rows are unavailable: champions the opponent
 * picked in the scouting sample, placed in every curated role tag they carry.
 * Untagged champions are dropped (role unknown), never guessed.
 */
export function championRolePools(championIds: readonly string[]): RolePools {
  const pools: Record<CompetitiveRole, string[]> = { top: [], jungle: [], mid: [], bot: [], support: [] };
  for (const championId of new Set(championIds)) {
    const roles = CHAMPIONS.find((champion) => champion.id === championId)?.roles ?? [];
    for (const role of roles) pools[role].push(championId);
  }
  return {
    top: pools.top.sort(),
    jungle: pools.jungle.sort(),
    mid: pools.mid.sort(),
    bot: pools.bot.sort(),
    support: pools.support.sort(),
  };
}

/** Naive count: sums live options per role, double-counting flex champions. */
export function naiveRoleOptionCount(feasibility: RoleFeasibilityResult): number {
  return COMPETITIVE_ROLES.reduce(
    (total, role) => total + Math.min(feasibility.perRole[role].required, feasibility.perRole[role].liveOptions.length),
    0,
  );
}
