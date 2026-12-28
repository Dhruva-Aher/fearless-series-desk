import { describe, expect, it } from "vitest";
import {
  COACH_POOL_STORAGE_KEY,
  clearCoachRolePools,
  formatCoachPoolText,
  loadCoachRolePools,
  parseCoachPoolText,
  saveCoachRolePools,
} from "./coach-pools";
import type { RolePools } from "./feasibility";

const pools: RolePools = {
  top: ["aatrox", "gwen"],
  jungle: ["sejuani"],
  mid: ["ahri"],
  bot: ["kai_sa"],
  support: ["rakan"],
};

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe("coach-entered role pools", () => {
  it("parses champion names and IDs, deduplicates entries and rejects unknown names", () => {
    const parsed = parseCoachPoolText({
      top: "Aatrox, gwen\naatrox",
      jungle: "Sejuani",
      mid: "Ahri",
      bot: "Kai'Sa",
      support: "Rakan",
    });
    expect(parsed).toEqual({ pools, unknownNames: [] });

    expect(parseCoachPoolText({
      top: "Not a champion",
      jungle: "",
      mid: "",
      bot: "",
      support: "",
    })).toMatchObject({ pools: null, unknownNames: ["Not a champion"] });
  });

  it("stores a versioned local profile and can reset it", () => {
    const store = storage();
    expect(saveCoachRolePools(store, pools)).toBe(true);
    expect(loadCoachRolePools(store)).toEqual(pools);
    expect(JSON.parse(store.values.get(COACH_POOL_STORAGE_KEY) ?? "{}")).toMatchObject({ version: 1 });

    expect(clearCoachRolePools(store)).toBe(true);
    expect(loadCoachRolePools(store)).toBeNull();
  });

  it("ignores malformed and stale storage and round-trips the editor text", () => {
    const store = storage();
    store.setItem(COACH_POOL_STORAGE_KEY, "{bad json");
    expect(loadCoachRolePools(store)).toBeNull();
    store.setItem(COACH_POOL_STORAGE_KEY, JSON.stringify({ version: 0, pools }));
    expect(loadCoachRolePools(store)).toBeNull();
    store.setItem(COACH_POOL_STORAGE_KEY, JSON.stringify({ version: 1, pools }));
    expect(parseCoachPoolText(formatCoachPoolText(loadCoachRolePools(store)!))).toEqual({
      pools,
      unknownNames: [],
    });
  });

  it("keeps storage failures non-fatal", () => {
    const unavailable = {
      getItem: () => { throw new Error("storage disabled"); },
      setItem: () => { throw new Error("quota exceeded"); },
      removeItem: () => { throw new Error("storage disabled"); },
    };
    expect(loadCoachRolePools(unavailable)).toBeNull();
    expect(saveCoachRolePools(unavailable, pools)).toBe(false);
    expect(clearCoachRolePools(unavailable)).toBe(false);
  });
});