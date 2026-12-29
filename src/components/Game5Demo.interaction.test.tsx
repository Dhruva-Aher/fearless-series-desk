/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SeriesDesk } from "./SeriesDesk";

let container: HTMLDivElement;
let root: Root;

function button(name: string) {
  return Array.from(container.querySelectorAll("button")).find((item) => item.textContent === name) ?? null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    json: async () => ({
      source: "aggregate-snapshot",
      opponentId: "fly",
      snapshotDate: "2026-12-28",
      provenance: "Test snapshot",
      scope: "test",
      championNames: {},
      summaries: {
        all: {
          pack: {
            opponentId: "fly",
            patchFilter: "all",
            matchCount: 0,
            dateRange: { from: "", to: "" },
            topBans: [],
            topPicks: [],
            blindPriorities: [],
            answersAfterBan: [],
            gameIndexShiftNotes: [],
          },
          winImpact: { draftCount: 0, rows: [] },
          selfScout: { draftCount: 0, bans: [], picks: [], earlyPicks: [], shifts: null, game1Count: 0, laterCount: 0, lowConfidence: true },
          recommendationPriorStrength: 20,
        },
      },
      recommendationEvidence: { method: "fearless-opportunity-counts-v3" },
      recommendationPriorStrength: 20,
      recommendationModelConfig: { method: "nested-chronological-top3-v1" },
    }),
  })));
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Game 5 demonstration workflow", () => {
  it("loads the exercise, applies Kindred, and undoes the plan change", async () => {
    await act(async () => {
      root.render(createElement(SeriesDesk));
    });
    await act(async () => {
      button("Explore Game 5 tradeoffs")?.click();
    });
    expect(container.textContent).toContain("Game 5 exercise");
    expect(container.textContent).toContain("Keep Sejuani");
    expect(container.textContent).toContain("Use Kindred");
    expect(container.textContent).toMatch(/Game 5 jungle Graves, Kindred/);
    expect(container.textContent).toMatch(/Game 5 jungle Graves, Sejuani/);

    await act(async () => {
      button("Apply Kindred and preserve Sejuani")?.click();
    });
    expect(container.textContent).toContain("Kindred");
    const applied = container.textContent ?? "";
    expect(applied).toContain("Use Kindred");

    await act(async () => {
      button("Undo last plan change")?.click();
    });
    expect(container.textContent).toMatch(/Keep Sejuani: Game 1 roles feasible/);

    for (const gameIndex of [1, 2, 3, 4]) {
      await act(async () => {
        button(`Lock Game ${gameIndex} picks and advance`)?.click();
      });
      expect(container.textContent).not.toContain("cannot be banned");
    }
    expect(container.textContent).toContain("Game 5");
    expect(container.textContent).toContain("Game 1 is locked");

    await act(async () => {
      button("Opponent takes Graves")?.click();
    });
    await act(async () => {
      button("Complete remaining roles")?.click();
    });
    expect(container.textContent).toContain("Existing selections were kept");
    expect(container.textContent).toContain("Graves");

    await act(async () => {
      button("Undo last plan change")?.click();
    });
    expect(container.textContent).toContain("Complete remaining roles");
  });
});
