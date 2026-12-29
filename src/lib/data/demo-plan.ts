import { completeJointComposition } from "@/lib/draft/joint-completion";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import { isGameLocked, spentForGame } from "@/lib/fearless/locks";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { SeriesState } from "@/lib/types";

export function createFlyQuestDemoPlan() {
  let next = createEmptySeries({
    format: "Bo3",
    opponentId: "fly",
    patch: "15.22",
  });
  next = updateGamePlan(next, 1, {
    priorityBans: ["aatrox", "xinzhao", "tristana", "ezreal", "nautilus"],
    plannedPicks: ["ksante", "sejuani", "azir", "jinx", "rakan"],
    opponentPicks: ["ornn", "maokai", "ahri", "varus", "rell"],
    winCondition:
      "Deny Xin/Aatrox G1 pair. Play Sejuani stack fights; Azir mid control into Herald.",
    branchIfDenied: [
      { denied: "sejuani", replaceWith: "nocturne" },
      { denied: "azir", replaceWith: "orianna" },
    ],
  });
  next = updateGamePlan(next, 2, {
    priorityBans: ["zyra", "akali"],
    plannedPicks: ["renekton", "vi", "orianna", "kai_sa", "alistar"],
    opponentPicks: ["rumble", "skarner", "tristana", "xayah", "leona"],
    winCondition:
      "If Sejuani spent, pivot Vi engage. Expect their G2 Xayah/Leona or Tristana package.",
    branchIfDenied: [{ denied: "vi", replaceWith: "xinzhao" }],
  });
  next = updateGamePlan(next, 3, {
    priorityBans: ["camille", "gwen", "jax"],
    plannedPicks: ["gnar", "nocturne", "viktor", "ziggs", "braum"],
    opponentPicks: ["jayce", "zyra", "sylas", "ezreal", "bard"],
    winCondition:
      "Fearless leftovers: poke/siege if engage tanks are spent. Keep bans on unspent engage options.",
    branchIfDenied: [],
  });
  return next;
}

/**
 * Hypothetical Bo5 coaching exercise. Pools are labelled assumptions, not a
 * professional roster and not an actual match. Game 1 is a complete legal board
 * so one substitution can be compared against the later-series plan.
 *
 * Bottleneck, stated as a modelling assumption:
 * Games 2–4 reserve Vi, Nocturne and Xin Zhao. Maokai is reserved for Game 3
 * support. The remaining Game 5 jungle options are Sejuani, Graves and Kindred.
 * Sejuani is not in the opponent pool. Graves and Kindred are.
 */
export const BO5_TRADEOFF_CHAMPION_ID = "sejuani";
export const BO5_TRADEOFF_ALTERNATE_ID = "kindred";
export const BO5_TRADEOFF_CONTEST_ID = "kindred";

export function bo5TradeoffRolePools(): { c9: RolePools; opponent: RolePools; label: string } {
  return {
    label: "Hypothetical coaching pools for this exercise. Not a Cloud9 or opponent roster.",
    c9: {
      top: ["ksante", "renekton", "gnar", "jayce", "rumble", "ornn", "gwen"],
      jungle: ["sejuani", "vi", "nocturne", "xinzhao", "maokai", "graves", "kindred"],
      mid: ["azir", "orianna", "sylas", "viktor", "ahri", "akali", "leblanc"],
      bot: ["jinx", "kai_sa", "xayah", "ezreal", "varus", "zeri", "aphelios"],
      support: ["rakan", "alistar", "maokai", "braum", "rell", "nautilus", "lulu"],
    },
    opponent: {
      top: ["ornn", "aatrox", "gnar", "gragas", "ksante", "jayce", "camille", "irelia"],
      jungle: ["skarner", "viego", "kindred", "nidalee", "poppy", "graves", "leesin"],
      mid: ["ahri", "viktor", "taliyah", "tristana", "azir", "ryze"],
      bot: ["varus", "ezreal", "ziggs", "jhin", "caitlyn", "samira"],
      support: ["rell", "nautilus", "bard", "leona", "braum", "thresh"],
    },
  };
}

export function createBo5TradeoffPlan() {
  let next = createEmptySeries({
    format: "Bo5",
    opponentId: "fly",
    patch: "15.22",
  });
  const games: Array<{
    bans: string[];
    c9: string[];
    opp: string[];
    win: string;
  }> = [
    {
      bans: ["camille", "leesin", "leblanc", "caitlyn", "lulu"],
      c9: ["ksante", "sejuani", "azir", "jinx", "rakan"],
      opp: ["ornn", "skarner", "ahri", "varus", "rell"],
      win: "Hypothetical exercise: both Game 1 junglers cover five roles. Compare what each choice leaves for Game 5.",
    },
    {
      bans: ["gwen", "graves", "zed", "samira", "thresh"],
      c9: ["gnar", "vi", "orianna", "kai_sa", "alistar"],
      opp: ["aatrox", "viego", "viktor", "ezreal", "nautilus"],
      win: "Hypothetical: Vi, and the other reserved junglers, stay planned for later games.",
    },
    {
      bans: ["jax", "nidalee", "ryze", "aphelios", "janna"],
      c9: ["jayce", "nocturne", "sylas", "xayah", "maokai"],
      opp: ["gragas", "leesin", "taliyah", "ziggs", "bard"],
      win: "Hypothetical: Maokai is reserved here as the remaining jungle flex, used on support.",
    },
    {
      bans: ["irelia", "karma", "annie", "caitlyn", "renata_glasc"],
      c9: ["rumble", "xinzhao", "akali", "zeri", "braum"],
      opp: ["camille", "poppy", "tristana", "jhin", "leona"],
      win: "Hypothetical: the last reserved C9 jungler is spent before Game 5.",
    },
    {
      bans: [],
      c9: [],
      opp: [],
      win: "Game 5 is left open so the tradeoff stays visible.",
    },
  ];
  games.forEach((game, index) => {
    next = updateGamePlan(next, (index + 1) as 1 | 2 | 3 | 4 | 5, {
      priorityBans: game.bans,
      plannedPicks: game.c9,
      opponentPicks: game.opp,
      winCondition: game.win,
      branchIfDenied: [],
    });
  });
  return next;
}

export interface Game5CompletionOutcome {
  status: "unchanged" | "completed" | "conflict" | "unavailable";
  state: SeriesState;
  explanation: string;
  conflicts: Array<{ team: string; explanation: string; alternatives: string[] }>;
}

/** Complete only the empty Game 5 roles. Existing selections stay mandatory. */
export function completeGame5Composition(state: SeriesState): Game5CompletionOutcome {
  if (state.format !== "Bo5" || isGameLocked(state, 5)) {
    return { status: "unavailable", state, explanation: "Game 5 is not open for completion.", conflicts: [] };
  }
  if (![1, 2, 3, 4].every((gameIndex) => isGameLocked(state, gameIndex as 1 | 2 | 3 | 4))) {
    return { status: "unavailable", state, explanation: "Lock Games 1–4 before completing Game 5.", conflicts: [] };
  }
  const game5 = state.games.find((game) => game.gameIndex === 5);
  if (!game5) {
    return { status: "unavailable", state, explanation: "Game 5 is not part of this series.", conflicts: [] };
  }
  const pools = bo5TradeoffRolePools();
  const result = completeJointComposition({
    c9Picks: game5.plannedPicks,
    opponentPicks: game5.opponentPicks,
    c9Pools: pools.c9,
    opponentPools: pools.opponent,
    unavailableChampionIds: spentForGame(state, 5),
    bannedChampionIds: game5.priorityBans,
  });
  if (result.status === "conflict") {
    return {
      status: "conflict",
      state,
      explanation: result.explanation,
      conflicts: result.conflicts.map((conflict) => ({
        team: conflict.team,
        explanation: conflict.explanation,
        alternatives: conflict.alternatives,
      })),
    };
  }
  if (result.status === "unchanged") {
    return { status: "unchanged", state, explanation: result.explanation, conflicts: [] };
  }
  return {
    status: "completed",
    state: updateGamePlan(state, 5, {
      plannedPicks: result.c9Picks,
      opponentPicks: result.opponentPicks,
    }),
    explanation: result.explanation,
    conflicts: [],
  };
}

/** Fill an open Game 5 without replacing existing selections. Returns null when completion is impossible. */
export function fillGame5ExerciseComposition(state: SeriesState): SeriesState | null {
  const outcome = completeGame5Composition(state);
  if (outcome.status === "completed" || outcome.status === "unchanged") return outcome.state;
  return null;
}