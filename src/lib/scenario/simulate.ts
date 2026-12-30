import { gameBans } from "@/lib/fearless/bans";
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
import { analyzeJointFeasibility, type JointFeasibilityResult } from "./joint";
import { assessComposition, type CompositionAssessment } from "@/lib/draft/composition";
import { analyzeTerminalResilience, contestChampion, type TerminalResilience } from "@/lib/draft/resilience";

export type ScenarioAction = "use-now" | "preserve" | "opponent-takes" | "ban";
export type ScenarioPoolSource =
  | "grid-player-observed"
  | "coach-entered"
  | "illustrative-champion-roles";

export interface ScenarioReplacements {
  /** C9 pick this action replaces. Required when C9 already has five picks. */
  c9?: string;
  /** Opponent pick this action replaces. Required when the opponent already has five picks. */
  opponent?: string;
  /** Existing priority ban to drop when the ban list is full. */
  ban?: string;
  /**
   * Champion that fills a pick slot freed by this action, for example when a
   * planned pick is preserved or banned. Without it the projection stays partial.
   */
  fill?: string;
}

export interface ScenarioInput {
  state: SeriesState;
  action: ScenarioAction;
  championId: string;
  c9RolePools: RolePools;
  /** null when opponent role information is unavailable. */
  opponentRolePools: RolePools | null;
  poolSource: ScenarioPoolSource;
  replacements?: ScenarioReplacements;
  /** When true, future planned picks may only be used in their planned game. */
  reserveFuturePicks?: boolean;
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
  /** complete = ten picks; partial = fewer; incomplete = a required choice is missing. */
  projection: "complete" | "partial" | "incomplete" | "illegal";
  missingPrerequisite: string | null;
  releasedChampionIds: string[];
  consumedChampionIds: string[];
  baselineJoint: JointFeasibilityResult;
  joint: JointFeasibilityResult;
  baselineC9Feasibility: RoleFeasibilityResult;
  c9Feasibility: RoleFeasibilityResult;
  baselineOpponentFeasibility: RoleFeasibilityResult;
  opponentFeasibility: RoleFeasibilityResult;
  opponentObservedRemaining: Record<CompetitiveRole, string[]>;
  futurePlanConflicts: FuturePlanConflictChange[];
  invalidatedBackupBranches: PlanIssue[];
  bottleneckNotes: string[];
  c9Composition: CompositionAssessment;
  opponentComposition: CompositionAssessment;
  terminalResilience: TerminalResilience | null;
  contestedTerminal: TerminalResilience | null;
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

/**
 * Every branch starts from the same base: the current plan with this champion
 * removed from the active game's picks and bans. The branch then adds it to
 * the relevant list (or leaves it out for "preserve") using engine rules.
 */
interface ScenarioSetResult {
  state: SeriesState;
  reason: string | null;
  note?: string;
  missing?: string;
  released: string[];
}

function listFor(action: ScenarioAction): ChampionListKey | null {
  if (action === "use-now") return "plannedPicks";
  if (action === "opponent-takes") return "opponentPicks";
  if (action === "ban") return "priorityBans";
  return null;
}

function replaceInList(
  state: SeriesState,
  gameIndex: GamePlan["gameIndex"],
  key: ChampionListKey,
  outgoing: string,
  incoming: string,
): SeriesState | null {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game || !game[key].includes(outgoing) || outgoing === incoming) return null;
  const without = toggleGameChampion(state, gameIndex, key, outgoing);
  const restriction = championRestriction(without, gameIndex, key, incoming);
  if (restriction.kind !== "available") return null;
  return toggleGameChampion(without, gameIndex, key, incoming);
}

function setForScenario(input: ScenarioInput): ScenarioSetResult {
  const { state, action, championId, replacements } = input;
  const gameIndex = state.activeGameIndex;
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  const released: string[] = [];
  if (!game) return { state, reason: "The active game is not part of this series.", released };
  if (isGameLocked(state, gameIndex)) return { state, reason: `Game ${gameIndex} is locked.`, released };
  if (!championId) return { state, reason: "Choose a champion to compare.", released };
  if (state.spentChampions.includes(championId)) {
    return { state, reason: `${championName(championId)} was spent in an earlier game.`, released };
  }

  const name = championName(championId);
  let next = state;

  const drop = (key: ChampionListKey, id: string) => {
    if (next.games.find((candidate) => candidate.gameIndex === gameIndex)?.[key].includes(id)) {
      next = toggleGameChampion(next, gameIndex, key, id);
      if (key !== "priorityBans") released.push(id);
    }
  };

  if (action === "preserve") {
    const onC9 = game.plannedPicks.includes(championId);
    const onOpponent = game.opponentPicks.includes(championId);
    drop("plannedPicks", championId);
    drop("opponentPicks", championId);
    if ((onC9 || onOpponent) && !replacements?.fill) {
      return {
        state: next,
        reason: null,
        released,
        missing: `${name} is already selected. Choose the champion that replaces it, or compare only the partial draft.`,
        note: "Partial draft: a selected champion was removed and no replacement was chosen.",
      };
    }
    if (replacements?.fill) {
      const key = onOpponent ? "opponentPicks" : "plannedPicks";
      const filled = replaceInList(next, gameIndex, key, championId, replacements.fill)
        ?? (championRestriction(next, gameIndex, key, replacements.fill).kind === "available"
          ? toggleGameChampion(next, gameIndex, key, replacements.fill)
          : null);
      if (!filled) return { state, reason: `${championName(replacements.fill)} cannot fill the freed slot.`, released };
      next = filled;
    }
    return { state: next, reason: null, released };
  }

  // A champion already used elsewhere in this game must leave that list first.
  if (game.plannedPicks.includes(championId) && action !== "use-now") drop("plannedPicks", championId);
  if (game.opponentPicks.includes(championId) && action !== "opponent-takes") drop("opponentPicks", championId);
  if (game.priorityBans.includes(championId) && action !== "ban") drop("priorityBans", championId);

  const key = listFor(action)!;
  const current = next.games.find((candidate) => candidate.gameIndex === gameIndex)!;
  if (current[key].includes(championId)) return { state: next, reason: null, released };

  const freedPick = released[0];
  const restriction = championRestriction(next, gameIndex, key, championId);
  if (restriction.kind === "list-full" && freedPick && replacements?.fill) {
    const fillKey: ChampionListKey = game.plannedPicks.includes(championId) ? "plannedPicks" : "opponentPicks";
    if (championRestriction(next, gameIndex, fillKey, replacements.fill).kind !== "available") {
      return { state, reason: `${championName(replacements.fill)} cannot fill the freed slot.`, released };
    }
    next = toggleGameChampion(next, gameIndex, fillKey, replacements.fill);
  }
  const afterFill = championRestriction(next, gameIndex, key, championId);
  if (afterFill.kind === "list-full") {
    const replacement = key === "plannedPicks" ? replacements?.c9 : key === "opponentPicks" ? replacements?.opponent : replacements?.ban;
    const listName = key === "plannedPicks" ? "C9 picks" : key === "opponentPicks" ? "opponent picks" : "priority bans";
    if (!replacement) {
      return {
        state,
        reason: null,
        released,
        missing: `${listName} are full (5/5). Choose which one ${name} replaces.`,
      };
    }
    const swapped = replaceInList(next, gameIndex, key, replacement, championId);
    if (!swapped) return { state, reason: `${championName(replacement)} is not a legal replacement in ${listName}.`, released };
    if (key !== "priorityBans") released.push(replacement);
    next = swapped;
  } else if (restriction.kind !== "available") {
    return { state, reason: restrictionMessage(restriction, championId), released };
  } else {
    next = toggleGameChampion(next, gameIndex, key, championId);
  }

  const freed = released[0];
  if (freed && replacements?.fill && action === "ban") {
    const fillKey: ChampionListKey = game.plannedPicks.includes(championId) ? "plannedPicks" : "opponentPicks";
    if (championRestriction(next, gameIndex, fillKey, replacements.fill).kind === "available") {
      next = toggleGameChampion(next, gameIndex, fillKey, replacements.fill);
    }
  } else if (freed && !replacements?.fill && action !== "ban" && (game.plannedPicks.includes(championId) || game.opponentPicks.includes(championId))) {
    return {
      state: next,
      reason: null,
      released,
      missing: `${name} was already selected. Choose the champion that fills the freed pick slot.`,
      note: "Partial draft: a pick slot was freed and no replacement was chosen.",
    };
  }

  return { state: next, reason: null, released };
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
    if (game.gameIndex < state.activeGameIndex) continue;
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
  const afterProjected = projected;
  const baselineSpent = beforeProjected.spentChampions;
  const spentAfterCurrentGame = afterProjected.spentChampions;
  const activeAfter = result.state.games.find((game) => game.gameIndex === gameIndex);
  const pickCount = (activeAfter?.plannedPicks.length ?? 0) + (activeAfter?.opponentPicks.length ?? 0);
  const projection = result.reason
    ? "illegal"
    : result.missing
      ? "incomplete"
      : pickCount === 10
        ? "complete"
        : "partial";
  const futureGameIndexes = Array.from({ length: futureGames }, (_, index) => gameIndex + index + 1);
  const reserved = (scenarioState: SeriesState) =>
    input.reserveFuturePicks
      ? scenarioState.games.flatMap((game) =>
          game.gameIndex <= gameIndex
            ? []
            : [
                ...game.plannedPicks.map((id) => ({ team: "c9" as const, gameIndex: game.gameIndex, championId: id })),
                ...game.opponentPicks.map((id) => ({ team: "opponent" as const, gameIndex: game.gameIndex, championId: id })),
              ],
        )
      : [];
  const futureBans = (scenarioState: SeriesState) =>
    scenarioState.games.flatMap((game) =>
      futureGameIndexes.includes(game.gameIndex)
        ? gameBans(game).map((championId) => ({ gameIndex: game.gameIndex, championId }))
        : [],
    );
  const baselineJoint = analyzeJointFeasibility({
    c9Pools: c9RolePools,
    opponentPools: opponentRolePools,
    futureGameIndexes,
    unavailableChampionIds: baselineSpent,
    reservedPicks: reserved(state),
    gameBans: futureBans(state),
  });
  const joint = analyzeJointFeasibility({
    c9Pools: c9RolePools,
    opponentPools: opponentRolePools,
    futureGameIndexes,
    unavailableChampionIds: spentAfterCurrentGame,
    reservedPicks: reserved(result.state),
    gameBans: futureBans(result.state),
  });
  const baselinePicks = new Set([
    ...(state.games.find((game) => game.gameIndex === gameIndex)?.plannedPicks ?? []),
    ...(state.games.find((game) => game.gameIndex === gameIndex)?.opponentPicks ?? []),
  ]);
  const afterPicks = new Set([...(activeAfter?.plannedPicks ?? []), ...(activeAfter?.opponentPicks ?? [])]);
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
  const emptyOpponent: RolePools = { top: [], jungle: [], mid: [], bot: [], support: [] };
  const opponentPoolsForIndependent = opponentRolePools ?? emptyOpponent;
  const baselineOpponentFeasibility = analyzeRoleFeasibility({
    rolePools: opponentPoolsForIndependent,
    gamesRemaining: futureGames,
    unavailableChampionIds: baselineSpent,
  });
  const opponentFeasibility = analyzeRoleFeasibility({
    rolePools: opponentPoolsForIndependent,
    gamesRemaining: futureGames,
    unavailableChampionIds: spentAfterCurrentGame,
  });
  const futurePlanConflicts = conflictChanges(beforeProjected, afterProjected);
  const terminalGameIndex = futureGameIndexes.at(-1) ?? gameIndex;
  const reservedIds = reserved(result.state).map((pick) => pick.championId);
  const terminalGame = result.state.games.find((game) => game.gameIndex === terminalGameIndex);
  const terminalBans = terminalGame ? gameBans(terminalGame) : [];
  const terminalResilience = futureGames > 0
    ? analyzeTerminalResilience({
        gameIndex: terminalGameIndex,
        pools: c9RolePools,
        unavailableChampionIds: spentAfterCurrentGame,
        reservedChampionIds: reservedIds,
        bannedChampionIds: terminalBans,
        opponentChampionIds: opponentRolePools ? COMPETITIVE_ROLES.flatMap((role) => opponentRolePools[role]) : [],
      })
    : null;
  const contestedId = terminalResilience?.roles
    .find((role) => role.role === "jungle")
    ?.contestedChampionIds.find((id) => id !== championId);
  const contestedTerminal = terminalResilience && contestedId
    ? contestChampion(terminalResilience, contestedId, c9RolePools, spentAfterCurrentGame, reservedIds, terminalBans)
    : null;
  const c9Composition = assessComposition({
    championIds: activeAfter?.plannedPicks ?? [],
    pools: c9RolePools,
    unavailableChampionIds: state.spentChampions,
    bannedChampionIds: activeAfter ? gameBans(activeAfter) : [],
    label: `C9 Game ${gameIndex}`,
  });
  const opponentComposition = assessComposition({
    championIds: activeAfter?.opponentPicks ?? [],
    pools: opponentRolePools,
    unavailableChampionIds: state.spentChampions,
    bannedChampionIds: activeAfter ? gameBans(activeAfter) : [],
    label: `Opponent Game ${gameIndex}`,
  });

  return {
    action,
    championId,
    possible,
    reason: result.reason ?? result.missing ?? null,
    applicable: possible && !result.missing?.includes("5/5"),
    note: result.note ?? result.missing ?? null,
    changedPlan: possible && !sameGameLists(result.state, state, gameIndex),
    poolSource,
    assumptions: actionAssumptions(action, championId),
    hypotheticalState: result.state,
    futureGames,
    spentAfterCurrentGame,
    projection,
    missingPrerequisite: result.missing ?? null,
    releasedChampionIds: result.released.filter((id) => !afterPicks.has(id)),
    consumedChampionIds: Array.from(afterPicks).filter((id) => !baselinePicks.has(id)),
    baselineJoint,
    joint,
    baselineC9Feasibility,
    c9Feasibility,
    baselineOpponentFeasibility,
    opponentFeasibility,
    opponentObservedRemaining: liveOptions(opponentPoolsForIndependent, spentAfterCurrentGame),
    futurePlanConflicts,
    invalidatedBackupBranches: futurePlanConflicts.flatMap((conflict) =>
      conflict.added.filter((issue) => issue.kind === "invalid-branch"),
    ),
    bottleneckNotes: bottleneckNotes(c9Feasibility, action),
    c9Composition,
    opponentComposition,
    terminalResilience,
    contestedTerminal,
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
  if (scenario.projection === "complete" && scenario.c9Composition.status === "role-infeasible") {
    return {
      applied: false,
      state: input.state,
      reason: scenario.c9Composition.explanations[0] ?? "This composition cannot cover five roles under the configured pools.",
    };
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
