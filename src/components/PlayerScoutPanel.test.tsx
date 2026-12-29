/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import { updateGamePlan } from "@/lib/fearless/engine";
import { PlayerScoutPanel } from "./PlayerScoutPanel";

let container: HTMLDivElement;
let root: Root;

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
});

function render(state = createFlyQuestDemoPlan()) {
  act(() => {
    root.render(createElement(PlayerScoutPanel, {
      patch: "all",
      opponentName: "FlyQuest",
      state,
    }));
  });
}

describe("production player availability", () => {
  it("does not list Game 1 bans as available now", () => {
    render();
    const text = container.textContent ?? "";
    expect(text).toContain("hypothetical");
    expect(text).toContain("Shared illustrative champions");
    for (const name of ["Aatrox", "Xin Zhao", "Tristana", "Ezreal", "Nautilus"]) {
      expect(text).toContain(`${name} · Banned this game`);
      expect(text).not.toContain(`${name} · Available now`);
    }
    expect(text).toContain("K'Sante · Selected by C9");
  });

  it("shows a banned champion as available again after the ban is removed", () => {
    const state = updateGamePlan(createFlyQuestDemoPlan(), 1, {
      priorityBans: ["xinzhao", "tristana", "ezreal", "nautilus"],
    });
    render(state);
    expect(container.textContent).toContain("Aatrox · Available now");
  });

  it("resolves coach profile names and rejects unknown champions", () => {
    render();
    const label = container.querySelector('input[aria-label="Profile label"]') as HTMLInputElement;
    const champions = container.querySelector('input[aria-label="Profile champions"]') as HTMLInputElement;
    const form = container.querySelector("form")!;
    const setValue = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    act(() => {
      setValue(label, "Top notes");
      setValue(champions, "K'Sante, Kai'Sa, Mystery Champ");
    });
    act(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(container.textContent).toContain("Unknown champion Mystery Champ");
    expect(container.textContent).toContain("Available now: Kai'Sa.");
    expect(container.textContent).not.toContain("Available now: K'Sante, Kai'Sa, Mystery Champ");
  });
});
