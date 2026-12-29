import { describe, expect, it } from "vitest";
import { analyzeRoleFeasibility, rolePoolsCoverAllRoles, type RolePools } from "./feasibility";

const roles = ["top", "jungle", "mid", "bot", "support"] as const;

type MutableRolePools = Record<(typeof roles)[number], string[]>;

function emptyPools(): MutableRolePools {
  return { top: [], jungle: [], mid: [], bot: [], support: [] };
}

function bruteForceCoverage(rolePools: RolePools, gamesRemaining: number): number {
  const slots = roles.flatMap((role) =>
    Array.from({ length: gamesRemaining }, () => role),
  );
  let best = 0;

  function visit(index: number, used: Set<string>, covered: number) {
    if (index === slots.length) {
      best = Math.max(best, covered);
      return;
    }
    visit(index + 1, used, covered);
    for (const championId of rolePools[slots[index]]) {
      if (used.has(championId)) continue;
      used.add(championId);
      visit(index + 1, used, covered + 1);
      used.delete(championId);
    }
  }

  visit(0, new Set(), 0);
  return best;
}

describe("role pool feasibility", () => {
  it("reassigns a flexible champion instead of reporting a false shortage", () => {
    const rolePools = emptyPools();
    rolePools.top = ["flex", "top-only"];
    rolePools.jungle = ["flex"];

    const result = analyzeRoleFeasibility({ rolePools, gamesRemaining: 1 });

    expect(result.maxCoveredSlots).toBe(2);
    expect(result.totalSlots).toBe(5);
    expect(result.assignments).toEqual(
      expect.arrayContaining([
        { role: "top", gameOffset: 1, championId: "top-only" },
        { role: "jungle", gameOffset: 1, championId: "flex" },
      ]),
    );
  });

  it("never assigns one champion to two future role slots", () => {
    const rolePools = emptyPools();
    rolePools.top = ["flex"];
    rolePools.jungle = ["flex"];

    const result = analyzeRoleFeasibility({ rolePools, gamesRemaining: 1 });

    expect(result.maxCoveredSlots).toBe(1);
    expect(new Set(result.assignments.map((entry) => entry.championId)).size).toBe(1);
    expect(result.perRole.top.shortage + result.perRole.jungle.shortage).toBe(1);
  });

  it("reports shortage by role and champions whose loss reduces coverage", () => {
    const rolePools = emptyPools();
    rolePools.top = ["top-a", "top-b"];
    rolePools.jungle = ["jungle-only"];

    const result = analyzeRoleFeasibility({ rolePools, gamesRemaining: 1 });

    expect(result.perRole.top).toMatchObject({ required: 1, covered: 1, shortage: 0 });
    expect(result.perRole.jungle).toMatchObject({ required: 1, covered: 1, shortage: 0 });
    expect(result.perRole.mid.shortage).toBe(1);
    expect(result.criticalChampionIds).toContain("jungle-only");
    expect(result.criticalChampionIds).not.toContain("top-a");
  });

  it("filters already unavailable champions and handles an empty pool", () => {
    const rolePools = emptyPools();
    rolePools.support = ["used", "live"];

    const result = analyzeRoleFeasibility({
      rolePools,
      gamesRemaining: 2,
      unavailableChampionIds: ["used"],
    });

    expect(result.perRole.support).toMatchObject({ required: 2, covered: 1, shortage: 1 });
    expect(result.liveOptionsByRole.support).toEqual(["live"]);
    expect(analyzeRoleFeasibility({ rolePools: emptyPools(), gamesRemaining: 3 }).maxCoveredSlots).toBe(0);
  });

  it("does not treat a pool missing a role as complete evidence", () => {
    expect(rolePoolsCoverAllRoles({
      top: ["rumble"],
      jungle: [],
      mid: ["viktor"],
      bot: ["jhin"],
      support: [],
    })).toBe(false);
    expect(rolePoolsCoverAllRoles({
      top: ["ornn"],
      jungle: ["skarner"],
      mid: ["ahri"],
      bot: ["varus"],
      support: ["rell"],
    })).toBe(true);
  });

  it("supports Bo3/Bo5 future demand and rejects invalid game counts", () => {
    const rolePools = emptyPools();
    rolePools.mid = ["m1", "m2", "m3", "m4"];

    expect(analyzeRoleFeasibility({ rolePools, gamesRemaining: 2 }).perRole.mid).toMatchObject({ required: 2, covered: 2 });
    expect(analyzeRoleFeasibility({ rolePools, gamesRemaining: 4 }).perRole.mid).toMatchObject({ required: 4, covered: 4 });
    expect(() => analyzeRoleFeasibility({ rolePools, gamesRemaining: -1 })).toThrow(/non-negative integer/i);
  });

  it("matches exhaustive enumeration across deterministic small pool fixtures", () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const rolePools = emptyPools();
      for (let champion = 0; champion < 7; champion += 1) {
        for (let roleIndex = 0; roleIndex < roles.length; roleIndex += 1) {
          if ((seed * (champion + 3) + roleIndex * 5 + champion) % 4 === 0) {
            rolePools[roles[roleIndex]].push(`c${champion}`);
          }
        }
      }
      const gamesRemaining = seed % 3;
      const unavailableChampionIds = seed % 2 === 0 ? ["c1", "c4"] : [];
      const availablePools = emptyPools();
      for (const role of roles) {
        availablePools[role] = rolePools[role].filter(
          (championId) => !unavailableChampionIds.includes(championId),
        );
      }

      expect(
        analyzeRoleFeasibility({ rolePools, gamesRemaining, unavailableChampionIds }).maxCoveredSlots,
      ).toBe(bruteForceCoverage(availablePools, gamesRemaining));
    }
  });
});