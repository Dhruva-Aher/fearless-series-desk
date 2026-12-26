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