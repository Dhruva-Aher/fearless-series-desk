import { describe, expect, it } from "vitest";
import { comparePatchesDescending } from "./patches";

describe("comparePatchesDescending", () => {
  it("orders each numeric patch segment descending rather than alphabetically", () => {
    expect(["16.9", "15.22", "16.16", "16.10"].sort(comparePatchesDescending)).toEqual([
      "16.16",
      "16.10",
      "16.9",
      "15.22",
    ]);
  });
});