import { describe, expect, it } from "vitest";
import { draftOrder, summarizeDraft } from "./order";

describe("LoL draft order", () => {
  it("has 20 actions and 5 picks per side", () => {
    const order = draftOrder("blue");
    expect(order).toHaveLength(20);
    expect(order.filter((s) => s.team === "us" && s.kind === "pick")).toHaveLength(5);
    expect(order.filter((s) => s.team === "opponent" && s.kind === "ban")).toHaveLength(5);
    expect(order[0]).toEqual({ team: "us", kind: "ban" });
  });

  it("flips first action when C9 is red", () => {
    expect(draftOrder("red")[0]).toEqual({ team: "opponent", kind: "ban" });
  });

  it("summarizes completed actions", () => {
    const summary = summarizeDraft([
      { championId: "aatrox", team: "us", kind: "ban" },
      { championId: "sejuani", team: "us", kind: "pick" },
      { championId: "ornn", team: "opponent", kind: "pick" },
    ]);
    expect(summary.ourBans).toEqual(["aatrox"]);
    expect(summary.ourPicks).toEqual(["sejuani"]);
    expect(summary.opponentPicks).toEqual(["ornn"]);
  });
});
