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

  it("asks for a swap only where one can actually reduce the breaking bans", async () => {
    const reducing = async (id: "A" | "B") => {
      const { state, pools } = studyScenario(id);
      const incoming = [...new Set(Object.values(pools.c9).flat())];
      for (const g of state.games.filter((game) => game.gameIndex < 5)) {
        for (const out of g.plannedPicks) {
          // Yield so the test runner's worker can answer its parent during this long search.
          await new Promise((resolve) => setImmediate(resolve));
          const better = incoming.some((into) => {
            const result = checkSwap(id, g.gameIndex, out, into);
            return result.legal && result.after! < result.before;
          });
          if (better) return true;
        }
      }
      return false;
    };
    expect(await reducing("A")).toBe(true);
    expect(await reducing("B")).toBe(false);
    expect(handout("A")).toContain("Change exactly one of your picks");
    expect(handout("B")).not.toContain("Change exactly one of your picks");
  }, 60_000);

  it("prints every champion by name and never asks about the tool before it is seen", () => {
    for (const id of ["A", "B"] as const) {
      // Champion lists are the numbered table rows and the role-pool lines.
      const listed = handout(id).split("\n").filter((line) => /^(\| \d|- \w+: )/.test(line))
        .flatMap((line) => line.replace(/^- \w+: |^\| \d \|/, "").split(/[,|]/));
      expect(listed.map((n) => n.trim()).filter((n) => /^[a-z]/.test(n))).toEqual([]);
      expect(handout(id)).not.toContain("Would you use");
    }
    expect(checkLineup("A", ["Gnar", "Sejuani", "Sylas", "Varus", "Milio"]).legal).toBe(true);
    expect(checkSwap("A", 1, "karma", "milio").after).toBe(0);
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
