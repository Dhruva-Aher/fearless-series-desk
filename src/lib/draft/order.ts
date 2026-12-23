export type DraftSide = "blue" | "red";
export type DraftTeam = "us" | "opponent";
export type DraftKind = "ban" | "pick";

export interface DraftStep {
  team: DraftTeam;
  kind: DraftKind;
}

/** Standard LoL 10-ban / 10-pick order, relative to blue side. */
const BLUE_ORDER: Array<{ side: DraftSide; kind: DraftKind }> = [
  { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" },
  { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" },
  { side: "red", kind: "pick" },
  { side: "blue", kind: "pick" },
  { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" },
  { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" },
  { side: "red", kind: "pick" },
  { side: "blue", kind: "pick" },
  { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" },
];

export function draftOrder(ourSide: DraftSide): DraftStep[] {
  return BLUE_ORDER.map((step) => ({
    kind: step.kind,
    team: step.side === ourSide ? "us" : "opponent",
  }));
}

export interface DraftActionRecord {
  championId: string;
  team: DraftTeam;
  kind: DraftKind;
}

export function summarizeDraft(actions: DraftActionRecord[]) {
  return {
    ourBans: actions.filter((a) => a.team === "us" && a.kind === "ban").map((a) => a.championId),
    opponentBans: actions
      .filter((a) => a.team === "opponent" && a.kind === "ban")
      .map((a) => a.championId),
    ourPicks: actions.filter((a) => a.team === "us" && a.kind === "pick").map((a) => a.championId),
    opponentPicks: actions
      .filter((a) => a.team === "opponent" && a.kind === "pick")
      .map((a) => a.championId),
  };
}
