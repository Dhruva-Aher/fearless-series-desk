import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";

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
 * Hypothetical Bo5 coaching exercise. Champion pools used by the simulator stay
 * labelled as illustrative or coach-entered; this plan is not a pro draft.
 * Game 1 is a complete legal board so a substitution can be compared.
 */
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
      opp: ["ornn", "maokai", "ahri", "varus", "rell"],
      win: "Hypothetical exercise: decide whether K'Sante is worth spending before Game 5.",
    },
    {
      bans: ["gwen", "viego", "zed", "jhin", "thresh"],
      c9: ["renekton", "vi", "orianna", "kai_sa", "alistar"],
      opp: ["aatrox", "xinzhao", "viktor", "ezreal", "nautilus"],
      win: "Hypothetical: second rotation after the Game 1 spend.",
    },
    {
      bans: ["jax", "kindred", "ryze", "aphelios", "janna"],
      c9: ["jayce", "nocturne", "sylas", "xayah", "braum"],
      opp: ["gnar", "skarner", "taliyah", "ziggs", "bard"],
      win: "Hypothetical: flex picks start to matter.",
    },
    {
      bans: ["irelia", "graves", "annie", "samira", "renata_glasc"],
      c9: ["rumble", "nidalee", "akali", "zeri", "karma"],
      opp: ["gragas", "poppy", "tristana", "zyra", "leona"],
      win: "Hypothetical: late-series pool pressure.",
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