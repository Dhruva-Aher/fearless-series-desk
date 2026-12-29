/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySeries } from "@/lib/fearless/engine";
import { PrepOverview } from "./PrepOverview";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("PrepOverview", () => {
  it("lists illustrative role availability without calling a smaller starting pool the tightest role", () => {
    act(() => {
      root.render(createElement(PrepOverview, {
        opponentName: "FlyQuest",
        format: "Bo3",
        state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
        patchLabel: "All patches",
        provenance: "Test snapshot",
        loading: false,
        pickRanking: null,
        banRanking: null,
        pack: {
          opponentId: "fly",
          patchFilter: "all",
          matchCount: 32,
          dateRange: { from: "2025-02-03", to: "2026-08-16" },
          topBans: [{ championId: "ziggs", count: 14, sampleSize: 32, rate: 14 / 32, byGameIndex: {} }],
          topPicks: [{ championId: "rumble", count: 6, sampleSize: 32, rate: 6 / 32, byGameIndex: {} }],
          blindPriorities: [],
          answersAfterBan: [],
          gameIndexShiftNotes: [],
        },
        decision: {
          category: "historical-tendency",
          headline: "FlyQuest most often banned Ziggs.",
          explanation: "Historical ban frequency.",
          evidence: ["14/32"],
          championIds: ["ziggs"],
          role: null,
          gameIndex: 1,
          source: "test",
          uncertainty: null,
          actionLabel: "Explore Ziggs",
          destination: "scenario",
        },
        onDecision: () => undefined,
        onExploreTradeoff: () => undefined,
        onOpenDraft: () => undefined,
        onOpenScouting: () => undefined,
        onOpenPlayers: () => undefined,
        onCompareChampion: () => undefined,
      }));
    });

    const text = container.textContent ?? "";
    expect(text).toContain("Cloud9 versus FlyQuest");
    expect(text).toContain("Ziggs");
    expect(text).toContain("14/32");
    expect(text).toContain("Rumble");
    expect(text).toContain("6/32");
    expect(text).toContain("No illustrative role has lost a tagged champion in this series state.");
    expect(text).not.toContain("Tightest illustrative role");
    expect(text).toContain("Explore Game 5 tradeoffs");
  });
});
