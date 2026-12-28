import { describe, expect, it } from "vitest";
import { toggleGameChampion } from "@/lib/fearless/engine";
import { createBo5TradeoffPlan } from "./demo-plan";
import { compareTradeoffFromState } from "./tradeoff-comparison";

describe("Game 5 tradeoff comparison", () => {
  it("recomputes jungle options from the edited series instead of the original fixture", () => {
    const original = compareTradeoffFromState(createBo5TradeoffPlan());
    expect(original.mode).toBe("open");
    if (original.mode !== "open") return;
    expect(original.fromCurrentPlan).toBe(false);
    expect(original.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual([
      "graves",
      "kindred",
    ]);

    let edited = createBo5TradeoffPlan();
    edited = toggleGameChampion(edited, 5, "priorityBans", "graves");
    const next = compareTradeoffFromState(edited);
    expect(next.mode).toBe("open");
    if (next.mode !== "open") return;
    expect(next.fromCurrentPlan).toBe(true);
    expect(next.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual(["kindred"]);
    expect(next.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual(["sejuani"]);
  });
});
