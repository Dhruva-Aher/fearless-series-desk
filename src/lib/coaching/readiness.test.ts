import { describe, expect, it } from "vitest";
import type { RolePools } from "@/lib/scenario/feasibility";
import { effectivePools, loadReadiness, poolFingerprint, READINESS_STORAGE_KEY, saveReadiness } from "./readiness";

const pools: RolePools = { top: ["gnar"], jungle: [], mid: ["karma"], bot: [], support: ["karma", "milio"] };

describe("coach readiness", () => {
  it("removes unplayable champion-roles only in the role answered", () => {
    const today = effectivePools(pools, { "karma:support": "unplayable" });
    expect(today.mid).toEqual(["karma"]);
    expect(today.support).toEqual(["milio"]);
  });

  it("counts a needs-practice champion-role only when the practice is assumed", () => {
    const record = { "milio:support": "practice" } as const;
    expect(effectivePools(pools, record).support).toEqual(["karma"]);
    expect(effectivePools(pools, record, new Set(["milio:support"])).support).toEqual(["karma", "milio"]);
    expect(effectivePools(pools, { "milio:support": "unplayable" }, new Set(["milio:support"])).support).toEqual(["karma"]);
  });

  it("keeps unanswered champion-roles and never changes the configured pools", () => {
    expect(effectivePools(pools, {})).toEqual(pools);
    effectivePools(pools, { "gnar:top": "unplayable" });
    expect(pools.top).toEqual(["gnar"]);
  });

  it("does not reuse answers across different role pools", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const first = poolFingerprint(pools);
    const other = poolFingerprint({ ...pools, jungle: ["vi"] });
    saveReadiness(storage, first, { "gnar:top": "ready" });
    expect(loadReadiness(storage, other)).toEqual({});
    saveReadiness(storage, other, { "gnar:top": "unplayable" });
    expect(loadReadiness(storage, first)).toEqual({ "gnar:top": "ready" });
    expect(poolFingerprint({ ...pools, support: ["milio", "karma"] })).toBe(first);
  });

  it("ignores stored values it does not recognize", () => {
    const stored = (value: string) => ({ getItem: (k: string) => (k === READINESS_STORAGE_KEY ? value : null) });
    expect(loadReadiness(stored('{"f":{"a:top":"ready","b:top":"great"}}'), "f")).toEqual({ "a:top": "ready" });
    expect(loadReadiness(stored("not json"), "f")).toEqual({});
  });
});
