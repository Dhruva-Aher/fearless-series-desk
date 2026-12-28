/** @vitest-environment jsdom */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import type { SeriesState } from "@/lib/types";
import { ScenarioSimulator } from "./ScenarioSimulator";

let container: HTMLDivElement;
let root: Root;
const latest: { state: SeriesState | null } = { state: null };

function Harness({ initial }: { initial: SeriesState }) {
  const [state, setState] = useState(initial);
  latest.state = state;
  return createElement(ScenarioSimulator, {
    state,
    onApply: setState,
    patch: "all",
    opponentObservedPickIds: ["rumble", "ryze", "rakan", "jinx"],
    opponentName: "FlyQuest",
  });
}

function buttonByText(text: string) {
  return Array.from(container.querySelectorAll("button")).find((button) => button.textContent === text) ?? null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  window.localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ScenarioSimulator", () => {
  it("compares four branches without touching the real plan until confirmed", () => {
    const initial = createFlyQuestDemoPlan();
    act(() => root.render(createElement(Harness, { initial })));

    expect(container.textContent).toContain("C9 role slots coverable");
    expect(container.textContent).toContain("Illustrative (not roster)");
    for (const label of ["Use now", "Preserve", "They take it", "Ban"]) {
      expect(container.querySelector("thead")?.textContent).toContain(label);
    }

    const select = container.querySelector<HTMLSelectElement>("#scenario-champion")!;
    expect(initial.games[0].plannedPicks).toContain(select.value);
    const chosen = select.value;

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    act(() => buttonByText("Apply: Neither side picks it now")?.click());
    expect(confirm).toHaveBeenCalledOnce();
    expect(latest.state).toBe(initial);

    confirm.mockReturnValue(true);
    act(() => buttonByText("Apply: Neither side picks it now")?.click());
    expect(latest.state!.games[0].plannedPicks).not.toContain(chosen);
    expect(latest.state!.games[1]).toEqual(initial.games[1]);
    expect(latest.state!.spentChampions).toEqual(initial.spentChampions);
  });

  it("offers no apply action for a locked game", () => {
    const initial = { ...createFlyQuestDemoPlan(), lockedGames: [1] as SeriesState["lockedGames"] };
    act(() => root.render(createElement(Harness, { initial })));
    const applyButtons = Array.from(container.querySelectorAll("button")).filter((button) =>
      button.textContent?.startsWith("Apply:"),
    );
    expect(applyButtons.length).toBe(4);
    expect(applyButtons.every((button) => button.disabled)).toBe(true);
  });
});
