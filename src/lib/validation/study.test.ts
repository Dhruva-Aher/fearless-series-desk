import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { breakingBans, checkLineup, checkSwap, handout, studyScenario } from "./study";

const answer = (id: "A" | "B") => {
  const { state, pools } = studyScenario(id);
  return breakingBans(state, pools);
};

describe("coaching study materials", () => {
  it("has two exercises with the same number of breaking bans", () => {
    expect(answer("A")).toEqual(["gnar", "sylas", "varus"]);
    expect(answer("B")).toEqual(["aphelios", "leblanc", "lulu"]);
  });

  it.each(["A", "B"] as const)("keeps the printed handout %s in step with the app's exercise", (id) => {
    const file = path.resolve(process.cwd(), `docs/validation/CHALLENGE_${id}.md`);
    expect(readFileSync(file, "utf8")).toBe(handout(id));
  });

  it("scores a proposed swap with the solver", () => {
    expect(checkSwap("A", 1, "Karma", "Milio")).toEqual({ legal: true, before: 3, after: 0 });
    expect(checkSwap("A", 1, "Karma", "Vi").legal).toBe(false);
  });

  it("rejects a lineup that reuses a spent champion", () => {
    expect(checkLineup("A", ["Gnar", "Sejuani", "Sylas", "Varus", "Bard"]).legal).toBe(true);
    expect(checkLineup("A", ["Gnar", "Vi", "Sylas", "Varus", "Bard"]).legal).toBe(false);
  });
});
