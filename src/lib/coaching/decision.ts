import { gameBans } from "@/lib/fearless/bans";
import { championName } from "@/lib/data/champions";
import { assessComposition } from "@/lib/draft/composition";
import { evaluateJointFeasibility } from "@/lib/draft/joint-feasibility";
import { analyzeGame5Outlook } from "@/lib/data/tradeoff-comparison";
import { isGameLocked, spentForGame } from "@/lib/fearless/locks";
import { maxGames } from "@/lib/fearless/engine";
import { confidenceFor } from "@/lib/insights/confidence";
import { illustrativeC9RolePools } from "@/lib/scenario/simulate";
import type { CompetitiveRole, SeriesState, TendencyPack } from "@/lib/types";
import type { RolePools } from "@/lib/scenario/feasibility";

export type DecisionDestination = "draft" | "scouting" | "players" | "scenario" | "report";

export interface CoachingDecision {
  category:
    | "illegal-draft"
    | "role-conflict"
    | "future-invalid"
    | "future-role-empty"
    | "critical-champion"
    | "contestable"
    | "flexibility"
    | "historical-tendency"
    | "series-complete"
    | "insufficient-evidence"
    | "general-preparation";
  headline: string;
  explanation: string;
  evidence: string[];
  championIds: string[];
  role: CompetitiveRole | null;
  gameIndex: number | null;
  source: string;
  uncertainty: string | null;
  actionLabel: string;
  destination: DecisionDestination;
  championId?: string;
}

export interface DecisionInput {
  state: SeriesState;
  opponentName: string;
  pack: TendencyPack;
  patchLabel: string;
  exercisePools?: { c9: RolePools; opponent: RolePools } | null;
  rankingsReady: boolean;
}

function activeGame(state: SeriesState) {
  return state.games.find((game) => game.gameIndex === state.activeGameIndex) ?? state.games[0];
}

function analyticalGame(state: SeriesState) {
  return state.games.find((game) => !isGameLocked(state, game.gameIndex)) ?? activeGame(state);
}

export function selectCoachingDecision(input: DecisionInput): CoachingDecision {
  const { state, pack, opponentName } = input;
  const viewed = activeGame(state);
  const game = analyticalGame(state);
  const pools = input.exercisePools?.c9 ?? illustrativeC9RolePools();
  const spent = new Set(spentForGame(state, game.gameIndex));
  const banned = new Set(gameBans(game));
  const lastGame = maxGames(state.format);
  const seriesComplete = (state.lockedGames ?? []).includes(lastGame as 1 | 2 | 3 | 4 | 5);

  if (seriesComplete) {
    return {
      category: "series-complete",
      headline: "The series is locked. Review the report.",
      explanation: "Every game in this series is locked. The report uses the locked plan, not the tab you last viewed.",
      evidence: [`${state.lockedGames?.length ?? 0} games locked`, `${state.spentChampions.length} champions spent`],
      championIds: [],
      role: null,
      gameIndex: lastGame,
      source: "Locked series state",
      uncertainty: null,
      actionLabel: "Open coaching report",
      destination: "report",
    };
  }

  const overlap = game.plannedPicks.filter((id) => game.opponentPicks.includes(id) || banned.has(id) || spent.has(id));
  if (overlap.length > 0) {
    const championId = overlap[0];
    return {
      category: "illegal-draft",
      headline: `${championName(championId)} conflicts with the current Game ${game.gameIndex} board.`,
      explanation: `${championName(championId)} is spent, banned, or selected by both teams. Review the selection before locking.`,
      evidence: [`Game ${game.gameIndex}`, championName(championId)],
      championIds: [championId],
      role: null,
      gameIndex: game.gameIndex,
      source: "Current draft",
      uncertainty: null,
      actionLabel: "Review the conflicting selection",
      destination: "draft",
      championId,
    };
  }

  if (state.format === "Bo5" && input.exercisePools && (state.lockedGames ?? []).includes(4)) {
    const outlook = analyzeGame5Outlook(state);
    if (!outlook.feasible) {
      const roles = outlook.uncoveredRoles;
      const role = roles.length === 1 ? roles[0] : null;
      const roleLabel = roles.length === 0
        ? "the remaining roles"
        : roles.length === 1
          ? roles[0]
          : roles.join(" and ");
      return {
        category: "future-invalid",
        headline: `The Game 5 plan cannot cover ${roleLabel}.`,
        explanation: outlook.conflictExplanation
          ?? "The current Game 5 selections and unavailable champions leave no feasible completion.",
        evidence: outlook.assignedChampionIds.map(championName),
        championIds: outlook.assignedChampionIds,
        role,
        gameIndex: 5,
        source: "Game 5 outlook",
        uncertainty: "This uses the labelled hypothetical exercise pools.",
        actionLabel: role ? `Inspect Game 5 ${role} availability` : "Inspect the Game 5 role conflict",
        destination: "draft",
      };
    }
    if (outlook.assignedChampionIds.length === 5) {
      const assigned = outlook.assignedJungleId;
      const backups = outlook.jungleOptions;
      return {
        category: backups.length === 0 ? "critical-champion" : "flexibility",
        headline: assigned
          ? `Game 5 jungle is ${championName(assigned)}.`
          : "Game 5 covers five roles.",
        explanation: backups.length === 0
          ? "The composition is complete. No backup jungler remains under these assumptions."
          : `The composition is complete. ${championName(assigned ?? backups[0])} is assigned. Backup jungler${backups.length === 1 ? "" : "s"}: ${backups.map(championName).join(", ")}.`,
        evidence: backups.map(championName),
        championIds: assigned ? [assigned, ...backups] : backups,
        role: "jungle",
        gameIndex: 5,
        source: "Game 5 outlook",
        uncertainty: "A backup is an unused alternative. Losing it does not by itself invalidate a completed assignment.",
        actionLabel: "Review the Game 5 composition",
        destination: "draft",
      };
    }
    if (!outlook.assignedJungleId && outlook.jungleOptions.length === 1) {
      const championId = outlook.jungleOptions[0];
      return {
        category: "critical-champion",
        headline: `Game 5 jungle has one remaining completion: ${championName(championId)}.`,
        explanation: "Jungle is still unfilled, and only one legal jungler remains under the current series constraints.",
        evidence: [championName(championId)],
        championIds: [championId],
        role: "jungle",
        gameIndex: 5,
        source: "Game 5 outlook",
        uncertainty: "Exercise pools are hypothetical.",
        actionLabel: `Inspect ${championName(championId)}`,
        destination: "draft",
        championId,
      };
    }
  }

  if (game.plannedPicks.length > 0 || game.opponentPicks.length > 0 || input.exercisePools) {
    const joint = evaluateJointFeasibility({
      c9Picks: game.plannedPicks,
      opponentPicks: game.opponentPicks,
      c9Pools: pools,
      opponentPools: input.exercisePools?.opponent ?? null,
      unavailableChampionIds: [...spent],
      bannedChampionIds: gameBans(game),
      requireComplete: isGameLocked(state, game.gameIndex),
      label: `Game ${game.gameIndex}`,
    });
    if (!joint.feasible && joint.status === "infeasible") {
      return {
        category: "role-conflict",
        headline: `Game ${game.gameIndex} cannot cover the required roles.`,
        explanation: joint.explanation,
        evidence: joint.roles,
        championIds: joint.championIds,
        role: joint.roles[0] ?? null,
        gameIndex: game.gameIndex,
        source: input.exercisePools ? "Game 5 exercise pools" : "Illustrative role tags",
        uncertainty: input.exercisePools
          ? "Joint coverage uses both configured pools. Viewing another game tab does not change this open-game check."
          : "Opponent pools are unavailable, so this check is C9-only.",
        actionLabel: "Open the draft board",
        destination: "draft",
      };
    }
    const assessment = assessComposition({
      championIds: game.plannedPicks,
      pools,
      unavailableChampionIds: [...spent, ...game.opponentPicks],
      bannedChampionIds: gameBans(game),
      label: "The current C9 composition",
    });
    if (game.plannedPicks.length === 5 && !assessment.feasible) {
      return {
        category: "role-conflict",
        headline: `Game ${game.gameIndex} cannot cover five roles.`,
        explanation: assessment.explanations[0] ?? "The current picks do not assign five distinct roles.",
        evidence: assessment.uncoveredRoles,
        championIds: game.plannedPicks,
        role: assessment.uncoveredRoles[0] ?? null,
        gameIndex: game.gameIndex,
        source: input.exercisePools ? "Game 5 exercise pools" : "Illustrative role tags",
        uncertainty: "Role tags are coaching assumptions, not a roster.",
        actionLabel: "Open the draft board",
        destination: "draft",
      };
    }
  }

  const topBan = pack.topBans[0];
  const topPick = pack.topPicks[0];
  const banConfidence = topBan ? confidenceFor(topBan.count, topBan.sampleSize) : "hidden";
  if (topBan && banConfidence === "solid") {
    const unavailable = spent.has(topBan.championId) || banned.has(topBan.championId);
    return {
      category: "historical-tendency",
      headline: unavailable
        ? `${opponentName} often banned ${championName(topBan.championId)}, and it is already unavailable.`
        : `${opponentName} most often banned ${championName(topBan.championId)}.`,
      explanation: unavailable
        ? `${championName(topBan.championId)} cannot be selected again in this series state.`
        : `This is a historical ban frequency, ${topBan.count}/${topBan.sampleSize}. It is not a prediction of the next draft.`,
      evidence: [`${topBan.count}/${topBan.sampleSize}`, input.patchLabel],
      championIds: [topBan.championId],
      role: null,
      gameIndex: viewed.gameIndex,
      source: "Opponent aggregate snapshot",
      uncertainty: "Counts describe the selected sample only.",
      actionLabel: unavailable ? "Open scouting evidence" : `Explore ${championName(topBan.championId)}`,
      destination: unavailable ? "scouting" : "scenario",
      championId: topBan.championId,
    };
  }

  if (!input.rankingsReady || pack.matchCount < 5 || banConfidence !== "solid") {
    return {
      category: "insufficient-evidence",
      headline: `Prepare against ${opponentName} without treating a thin sample as a pattern.`,
      explanation: topPick
        ? `The current sample has ${pack.matchCount} games. Repeated tendencies are not strong enough for a sharper call.`
        : `No repeated opponent tendency is available for ${input.patchLabel}.`,
      evidence: [`${pack.matchCount} games`],
      championIds: [],
      role: null,
      gameIndex: game.gameIndex,
      source: "Opponent aggregate snapshot",
      uncertainty: "Weak or missing evidence. The desk abstains from a champion recommendation.",
      actionLabel: "Open scouting evidence",
      destination: "scouting",
    };
  }

  return {
    category: "general-preparation",
    headline: `Plan Game ${game.gameIndex} against ${opponentName}.`,
    explanation: "Start from the current board, then check which champions are already spent.",
    evidence: [`${state.spentChampions.length} spent`],
    championIds: [],
    role: null,
    gameIndex: game.gameIndex,
    source: "Series state",
    uncertainty: null,
    actionLabel: "Open the draft board",
    destination: "draft",
  };
}
