import { describe, expect, it } from "vitest";
import { estimateRate, wilsonInterval } from "./estimate";

describe("statistical rate estimates", () => {
  it("keeps rare observations distinct from high probability", () => {
    const rare = estimateRate(3, 100, 0.2, 10);
    expect(rare.observedRate).toBe(0.03);
    expect(rare.posteriorMean).toBeLessThan(0.5);
    expect(rare.quality).toBe("strong");
  });

  it("shrinks sparse perfect records and labels their uncertainty", () => {
    const sparse = estimateRate(3, 3, 0.2, 10);
    const perfect = estimateRate(5, 5, 0.2, 10);
    expect(sparse.posteriorMean).toBeLessThan(perfect.posteriorMean!);
    expect(sparse.quality).toBe("limited");
    expect(perfect.quality).toBe("moderate");
  });

  it.each([
    [8, 10, 0.8],
    [30, 50, 0.6],
    [80, 100, 0.8],
  ])("returns finite point estimates for %i/%i", (count, opportunities, expected) => {
    const estimate = estimateRate(count, opportunities, 0.2, 10);
    expect(estimate.observedRate).toBe(expected);
    expect(Number.isFinite(estimate.posteriorMean)).toBe(true);
  });

  it("distinguishes no events from no opportunities", () => {
    expect(estimateRate(0, 20, 0.15, 10)).toMatchObject({
      observedRate: 0,
      quality: "strong",
    });
    expect(estimateRate(0, 0, 0.15, 10)).toMatchObject({
      observedRate: null,
      quality: "insufficient",
    });
    expect(estimateRate(0, 0).posteriorMean).toBeNull();
  });

  it("returns bounded Wilson intervals for edge and very large counts", () => {
    for (const [count, opportunities] of [
      [0, 20],
      [5, 5],
      [8, 10],
      [80, 100],
      [5_000_000_000, 10_000_000_000],
    ]) {
      const interval = wilsonInterval(count, opportunities);
      expect(interval).not.toBeNull();
      expect(interval!.lower).toBeGreaterThanOrEqual(0);
      expect(interval!.upper).toBeLessThanOrEqual(1);
      expect(interval!.lower).toBeLessThanOrEqual(interval!.upper);
    }
  });

  it.each([
    [-1, 10],
    [11, 10],
    [1.5, 10],
    [Number.NaN, 10],
    [1, Number.POSITIVE_INFINITY],
  ])("rejects invalid counts %s/%s", (count, opportunities) => {
    expect(() => estimateRate(count, opportunities)).toThrow(RangeError);
  });

  it("rejects invalid priors", () => {
    expect(() => estimateRate(1, 2, 1.1, 5)).toThrow(RangeError);
    expect(() => estimateRate(1, 2, 0.5, -1)).toThrow(RangeError);
  });
});