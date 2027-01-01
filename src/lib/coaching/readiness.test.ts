import { describe, expect, it } from "vitest";
import type { RolePools } from "@/lib/scenario/feasibility";
import { loadReadiness, readinessChecks, readinessVerdict } from "./readiness";

const pools: RolePools = { top: [], jungle: [], mid: ["karma"], bot: [], support: ["karma", "milio"] };
const checks = readinessChecks({ gameIndex: 1, outgoingChampionId: "karma", incomingChampionId: "milio" }, pools);

describe("repair readiness", () => {
  it("asks about the swapped-in champion and every role of the held one", () => {
    expect(checks.map((c) => `${c.use} ${c.key}`)).toEqual(["swap-in milio:support", "held karma:mid", "held karma:support"]);
  });

  it("stays unchecked until both champions are answered", () => {
    expect(readinessVerdict(checks, {})).toBe("unchecked");
    expect(readinessVerdict(checks, { "milio:support": "ready" })).toBe("unchecked");
  });

  it("needs only one playable role per champion", () => {
    expect(readinessVerdict(checks, { "milio:support": "ready", "karma:mid": "unplayable", "karma:support": "ready" })).toBe("ready");
  });

  it("is as weak as the weaker champion", () => {
    expect(readinessVerdict(checks, { "milio:support": "practice", "karma:mid": "ready" })).toBe("practice");
    expect(readinessVerdict(checks, { "milio:support": "unplayable" })).toBe("unplayable");
  });

  it("ignores stored values it does not recognize", () => {
    expect(loadReadiness({ getItem: () => '{"a:top":"ready","b:top":"great"}' })).toEqual({ "a:top": "ready" });
    expect(loadReadiness({ getItem: () => "not json" })).toEqual({});
  });
});
