import { gameBans } from "@/lib/fearless/bans";
import { championName } from "@/lib/data/champions";
import { validateGamePlan, type PlanIssue } from "@/lib/fearless/locks";
import { maxGames } from "@/lib/fearless/engine";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";
import { assessComposition, type CompositionAssessment } from "./composition";
import { evaluateJointFeasibility } from "./joint-feasibility";

export interface DraftValidationContext {
  c9Pools?: RolePools | null;
  opponentPools?: RolePools | null;
  allowOffMeta?: boolean;
}

export interface GameDraftAssessment {
  gameIndex: SeriesState["activeGameIndex"];
  fearlessIssues: PlanIssue[];
  c9: CompositionAssessment | null;
  opponent: CompositionAssessment | null;
  lockable: boolean;
  reasons: string[];
}

function spentBefore(state: SeriesState, gameIndex: SeriesState["activeGameIndex"]): string[] {
  return state.games
    .filter((game) => game.gameIndex < gameIndex)
    .flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]);
}

export function assessGameDraft(
  state: SeriesState,
  gameIndex: SeriesState["activeGameIndex"],
  context: DraftValidationContext = {},
): GameDraftAssessment {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  const fearlessIssues = validateGamePlan(state, gameIndex);
  if (!game) {
    return {
      gameIndex,
      fearlessIssues,
      c9: null,
      opponent: null,
      lockable: false,
      reasons: [`Game ${gameIndex} is not part of this series.`],
    };
  }

  const unavailable = spentBefore(state, gameIndex);
  const complete = game.plannedPicks.length === 5 && game.opponentPicks.length === 5;
  const c9 = complete || game.plannedPicks.length > 0
    ? assessComposition({
        championIds: game.plannedPicks,
        pools: context.c9Pools ?? null,
        unavailableChampionIds: unavailable,
        bannedChampionIds: gameBans(game),
        label: `C9 Game ${gameIndex}`,
      })
    : null;
  const opponent = complete || game.opponentPicks.length > 0
    ? assessComposition({
        championIds: game.opponentPicks,
        pools: context.opponentPools ?? null,
        unavailableChampionIds: unavailable,
        bannedChampionIds: gameBans(game),
        label: `Opponent Game ${gameIndex}`,
      })
    : null;

  const reasons = fearlessIssues.filter((issue) => issue.kind !== "incomplete").map((issue) => issue.message);
  const poolsProvided = { c9: context.c9Pools != null, opponent: context.opponentPools != null };
  const roleBlocks = (
    [
      [c9, poolsProvided.c9],
      [opponent, poolsProvided.opponent],
    ] as const
  ).flatMap(([assessment, provided]) => {
    if (!assessment || !complete || !provided) return [];
    if (assessment.status === "feasible") return [];
    if (context.allowOffMeta && (assessment.status === "role-infeasible" || assessment.status === "role-uncertain")) return [];
    if (assessment.status === "role-infeasible" || assessment.status === "role-uncertain" || assessment.status === "illegal") {
      return [assessment];
    }
    return [];
  });
  for (const assessment of roleBlocks) reasons.push(...assessment.explanations);
  if (context.allowOffMeta && complete && [c9, opponent].some((assessment) => assessment && assessment.status !== "feasible")) {
    reasons.push("Off-meta override is on. Tournament rules still apply; role-pool feasibility is not being enforced.");
  }
  if (complete && (!poolsProvided.c9 || !poolsProvided.opponent)) {
    reasons.push("Role pools are incomplete, so this lock checks Fearless rules only. Role feasibility stays unknown.");
  }
  if (context.c9Pools && context.opponentPools) {
    const joint = evaluateJointFeasibility({
      c9Picks: game.plannedPicks,
      opponentPicks: game.opponentPicks,
      c9Pools: context.c9Pools,
      opponentPools: context.opponentPools,
      unavailableChampionIds: unavailable,
      bannedChampionIds: gameBans(game),
      requireComplete: complete,
      label: `Game ${gameIndex}`,
    });
    if (!joint.feasible && joint.status !== "insufficient-information") {
      reasons.push(joint.explanation);
      if (complete && !context.allowOffMeta) {
        roleBlocks.push({
          status: "role-infeasible",
          legal: true,
          feasible: false,
          assignments: [],
          uncoveredRoles: joint.roles,
          contestedChampionIds: joint.championIds,
          unknownChampionIds: [],
          explanations: [joint.explanation],
          replacements: [],
        });
      }
    }
  }

  const fearlessBlocks = fearlessIssues.filter((issue) => issue.kind !== "incomplete");
  const incomplete = fearlessIssues.some((issue) => issue.kind === "incomplete");
  return {
    gameIndex,
    fearlessIssues,
    c9,
    opponent,
    lockable: fearlessBlocks.length === 0 && roleBlocks.length === 0 && !incomplete,
    reasons: Array.from(new Set(reasons)),
  };
}

export function seriesIsComplete(state: SeriesState): boolean {
  const last = maxGames(state.format);
  return (state.lockedGames ?? []).includes(last as SeriesState["activeGameIndex"])
    && state.games.every((game) => (state.lockedGames ?? []).includes(game.gameIndex));
}

export function describeReplacementCost(championId: string, laterGames: number[]): string {
  if (laterGames.length === 0) return `${championName(championId)} is not reserved for a later game.`;
  return `${championName(championId)} is reserved for Game ${laterGames.join(", ")}, so using it now would invalidate that reservation.`;
}
