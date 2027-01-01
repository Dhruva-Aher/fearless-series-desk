/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import scoutSnapshot from "@/lib/data/scout-snapshot.json";
import { scoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { SeriesDesk } from "./SeriesDesk";

let container: HTMLDivElement;
let root: Root;

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttons = (scope: ParentNode = container) => [...scope.querySelectorAll("button")];
const card = () => container.querySelector<HTMLElement>('section[aria-label="Resilience-improving coaching comparison"]');
const text = () => card()?.textContent ?? "";
const cardButton = (label: string) => buttons(card()!).find((b) => b.textContent?.startsWith(label));
async function click(button: HTMLButtonElement | undefined) {
  expect(button).toBeDefined();
  await act(async () => { button!.click(); });
  await settle();
}
const picker = (title: string) => container.querySelector<HTMLElement>(`[role="group"][aria-label="${title}"]`)!;
/** Activate a list, then return its champion button in the shared browser grid. */
async function tile(title: string, name: string) {
  await click(picker(title).querySelector<HTMLButtonElement>("button")!);
  return buttons().find((b) => b.getAttribute("aria-label")?.startsWith(`${name}, `))!;
}
async function openDraftGame5() {
  await click(container.querySelector<HTMLButtonElement>('button[data-workspace="draft"]')!);
  await click(buttons().find((b) => b.textContent?.startsWith("Game 5")));
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const opponent = new URL(String(input), "http://localhost").searchParams.get("opponent") ?? "fly";
    return { ok: true, json: async () => scoutSnapshotApiPayload(scoutSnapshot, opponent) } as Response;
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(SeriesDesk)));
  await settle();
  if (!buttons().some((b) => b.textContent === "Compare resilience repair (TL)")) {
    await click(buttons().find((b) => b.textContent === "Series controls"));
  }
  await click(buttons().find((b) => b.textContent === "Compare resilience repair (TL)"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("resilience exercise, end to end", () => {
  it("shows 40 spent champions and refuses them in Game 5", async () => {
    expect(container.textContent).toContain("40 spent");
    await openDraftGame5();
    for (const list of ["C9 picks", "opponent picks", "priority bans", "observed opponent bans"]) {
      const champion = await tile(`Game 5 ${list}`, "Vi");
      expect(champion.getAttribute("aria-label")).toBe("Vi, spent");
      expect(champion.disabled).toBe(true);
    }
    expect(text()).toContain("3 breaking / 17 valid sets");
  });

  it("leaves the exercise when the opponent or format changes", async () => {
    for (const value of ["fly", "Bo3"]) {
      const select = [...container.querySelectorAll("select")]
        .find((s) => [...s.options].some((o) => o.value === value))!;
      await act(async () => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await settle();
      expect(card()).toBeNull();
      await click(buttons().find((b) => b.textContent === "Compare resilience repair (TL)"));
      expect(text()).toContain("3 breaking / 17 valid sets");
    }
  });

  it("keeps a Game 5 ban through apply, switch and restore", async () => {
    await openDraftGame5();
    await click(await tile("Game 5 priority bans", "Gnar"));
    const banned = () => picker("Game 5 priority bans").textContent?.includes("Gnar");
    expect(banned()).toBe(true);
    for (const label of ["Apply G1", "Restore G1 Karma"]) {
      await click(cardButton(label));
      expect(banned()).toBe(true);
    }
  });

  it("labels every apply button with what it does", async () => {
    await click(cardButton("Run counterfactual search"));
    expect(cardButton("Apply G1 Karma → Bard")?.disabled).toBe(false);
    await click(cardButton("Apply G1 Karma → Milio"));
    expect(text()).toContain("After · G1 Karma → Milio (applied)");
    await click(cardButton("Switch to G1 Karma → Bard"));
    expect(text()).toContain("After · G1 Karma → Bard (applied)");
    // The primary button, matched exactly (the alternative adds its break counts).
    const primary = buttons(card()!).find((b) => b.textContent === "Applied: G1 Karma → Bard");
    expect(primary?.disabled).toBe(true);
    expect(buttons(card()!).filter((b) => !b.disabled && /Applied/.test(b.textContent ?? ""))).toEqual([]);
    await click(cardButton("Undo last plan change"));
    expect(text()).toContain("After · G1 Karma → Milio (applied)");
  });

  it("updates the watchlist from the repaired draft", async () => {
    const watch = () => text().match(/1\. Ban watchlist(.*?)2\. Expose/)?.[1] ?? "";
    expect(watch()).toContain("Bard");
    await click(cardButton("Apply G1 Karma → Milio"));
    await click(cardButton("Run counterfactual search"));
    await click(cardButton("Switch to G1 Karma → Bard"));
    expect(watch()).not.toContain("Bard");
  });

  it("records an observed opponent ban on a locked game and lists it first", async () => {
    await click(container.querySelector<HTMLButtonElement>('button[data-workspace="draft"]')!);
    await click(buttons().find((b) => b.textContent?.startsWith("Game 4")));
    await click(await tile("Game 4 observed opponent bans", "Maokai"));
    expect(picker("Game 4 observed opponent bans").textContent).toContain("Maokai");
    expect(text()).toContain("Ban watchlistMaokai (banned 1× this series)");
  });

  it("blocks a champion the opponent banned in Game 5 from every Game 5 list", async () => {
    await openDraftGame5();
    await click(await tile("Game 5 observed opponent bans", "Gnar"));
    for (const list of ["C9 picks", "opponent picks", "priority bans"]) {
      const champion = await tile(`Game 5 ${list}`, "Gnar");
      expect(champion.getAttribute("aria-label")).toBe("Gnar, banned this game");
      expect(champion.disabled).toBe(true);
    }
  });

  it("states the Game 1 to Game 5 consequence, with method detail collapsed", () => {
    expect(text()).toContain("With Karma used in Game 1, 3 of 17 tested opponent responses leave no legal five-role lineup for Game 5.");
    expect(text()).toContain("With Milio there instead: 0 of 17.");
    const evidence = [...container.querySelectorAll("details")].find((d) => d.textContent?.includes("Exposure score"));
    expect(evidence?.open).toBe(false);
  });

  it("does not repeat the opening banner once the exercise is loaded", () => {
    expect(container.querySelector("#flagship-heading")).toBeNull();
  });

  it("makes no comparison claim at budget zero", async () => {
    const budget = [...container.querySelectorAll("select")]
      .find((s) => [...s.options].some((o) => o.textContent === "No extra interference"))!;
    await act(async () => {
      budget.value = "0";
      budget.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(text()).toContain("Nothing to verify at budget 0.");
    expect(text()).not.toContain("removes 0");
  });
});

// Each answer reruns the full search on the main thread here (no Worker in jsdom).
describe("coach readiness", { timeout: 30_000 }, () => {
  afterEach(() => window.localStorage.clear());
  const LABELS = ["Stage-ready", "Needs practice", "Can’t play"];
  const answer = (champion: string, label: string) =>
    click(buttons(card()!.querySelector<HTMLElement>(`[aria-label="Readiness for ${champion}"]`)!)[LABELS.indexOf(label)]);
  const decision = () => card()!.querySelector('[data-testid="coach-decision"]')!.textContent ?? "";

  it("needs both supports: ruling either out leaves no swap that helps", async () => {
    await click(cardButton("Run counterfactual search"));
    for (const champion of ["Bard, support", "Milio, support"]) {
      await answer(champion, "Can’t play");
      expect(decision()).toContain("No tested change helps");
      expect(cardButton("No improving swap found")!.disabled).toBe(true);
      await answer(champion, "Can’t play");
      expect(cardButton("Apply G1")!.textContent).toBe("Apply G1 Karma → Bard");
    }
  });

  it("recommends practice, labelled conditional, then flags it if that falls through", async () => {
    await click(cardButton("Run counterfactual search"));
    await answer("Bard, support", "Needs practice");
    expect(decision()).toMatch(/Conditional: G1 Karma → (Bard|Milio), and practise Bard support/);
    expect(text()).toContain("once practised: 0 of 17");
    expect(text()).not.toContain("0 of 0");
    await click(cardButton("Apply G1"));
    expect(text()).toContain("the counts below assume practice on Bard support");
    expect(text()).toContain("0 breaking / 17 valid sets");
    await answer("Bard, support", "Can’t play");
    expect(text()).toContain("needs a champion you have marked as not playable now");
    await click(cardButton("Restore G1 Karma"));
    expect(text()).not.toContain("needs a champion you have marked");
    await answer("Bard, support", "Needs practice");
    await click(cardButton("Apply G1"));
    await click(cardButton("Reset"));
    expect(text()).not.toContain("the counts below assume practice");
  });
});
