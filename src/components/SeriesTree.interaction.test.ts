// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerChampionName } from "@/lib/data/champions";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import { addDenialBranch, createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import type { SeriesState } from "@/lib/types";
import { SeriesDesk } from "./SeriesDesk";
import { SeriesTree } from "./SeriesTree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const latest: { state: SeriesState | null } = { state: null };

function Harness({ initial }: { initial: SeriesState }) {
  const [state, setState] = useState(initial);
  latest.state = state;
  return createElement(SeriesTree, { state, onChange: setState });
}

function mount(element: ReturnType<typeof createElement>) {
  act(() => root.render(element));
}

function setValue(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

function click(el: Element | null) {
  if (!el) throw new Error("element not found");
  act(() => {
    (el as HTMLElement).click();
  });
}

function picker(title: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[role="group"][aria-label="${title}"]`);
  if (!el) throw new Error(`picker ${title} not found`);
  return el;
}

function browser(): HTMLElement {
  const el = Array.from(container.querySelectorAll("p")).find((node) => node.textContent?.startsWith("Champion browser"));
  const root = el?.parentElement?.parentElement;
  if (!root) throw new Error("champion browser not found");
  return root;
}

function search(title: string): HTMLInputElement {
  return picker(title).querySelector<HTMLInputElement>('input[type="search"]')!;
}

function selectedNames(title: string): string[] {
  return Array.from(
    picker(title).querySelectorAll(`[aria-label="${title} selected"] li > span:first-child`),
  ).map((el) => el.textContent ?? "");
}

function option(title: string, name: string): HTMLButtonElement | null {
  const input = search(title);
  if (document.activeElement !== input) {
    act(() => input.focus());
  }
  return browser().querySelector<HTMLButtonElement>(`button[aria-label^="${name}, "]`);
}

function removeButton(title: string, name: string): HTMLButtonElement | null {
  return picker(title).querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name} from ${title}"]`);
}

function tab(gameIndex: number) {
  return container.querySelector(`#game-tab-${gameIndex}`);
}

const C9 = (g: number) => `Game ${g} C9 picks`;
const BANS = (g: number) => `Game ${g} priority bans`;
const THEIRS = (g: number) => `Game ${g} opponent picks`;

beforeEach(() => {
  registerChampionName("pantheon", "Pantheon");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  latest.state = null;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function emptyBo3() {
  return createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
}

describe("persistent selected champions", () => {
  it("keeps a searched, dynamically registered pick visible after clearing or changing search", () => {
    mount(createElement(Harness, { initial: emptyBo3() }));

    setValue(search(C9(1)), "panth");
    click(option(C9(1), "Pantheon"));
    expect(latest.state?.games[0].plannedPicks).toEqual(["pantheon"]);

    setValue(search(C9(1)), "");
    expect(option(C9(1), "Pantheon")).toBeNull(); // registered-only champs stay out of the default grid
    expect(selectedNames(C9(1))).toEqual(["Pantheon"]);

    setValue(search(C9(1)), "Ahri");
    expect(selectedNames(C9(1))).toEqual(["Pantheon"]);

    setValue(search(C9(1)), "no champion has this name");
    expect(browser().textContent).toContain("No champions match this search.");
    expect(selectedNames(C9(1))).toEqual(["Pantheon"]);

    click(removeButton(C9(1), "Pantheon"));
    expect(latest.state?.games[0].plannedPicks).toEqual([]);
    expect(selectedNames(C9(1))).toEqual([]);
  });

  it("lists multiple curated and registered selections once each", () => {
    registerChampionName("ambessa", "Ambessa");
    mount(createElement(Harness, { initial: emptyBo3() }));

    setValue(search(C9(1)), "panth");
    click(option(C9(1), "Pantheon"));
    setValue(search(C9(1)), "ambes");
    click(option(C9(1), "Ambessa"));
    setValue(search(C9(1)), "azir");
    click(option(C9(1), "Azir"));
    setValue(search(C9(1)), "");

    expect(selectedNames(C9(1))).toEqual(["Pantheon", "Ambessa", "Azir"]);
    // Same champion is blocked on the other side of the same game.
    setValue(search(THEIRS(1)), "panth");
    expect(option(THEIRS(1), "Pantheon")?.disabled).toBe(true);
    click(option(THEIRS(1), "Pantheon"));
    expect(latest.state?.games[0].opponentPicks).toEqual([]);
  });
});

describe("picker capacity and availability", () => {
  it("disables full C9 picks, including registered champions, and restores options after removal", () => {
    registerChampionName("pantheon", "Pantheon");
    mount(createElement(Harness, { initial: createFlyQuestDemoPlan() }));

    setValue(search(C9(1)), "renekton");
    const renekton = option(C9(1), "Renekton");
    expect(renekton?.disabled).toBe(true);
    expect(renekton?.getAttribute("aria-label")).toContain("list full (5/5)");
    click(renekton);
    expect(latest.state?.games[0].plannedPicks).toHaveLength(5);

    setValue(search(C9(1)), "pantheon");
    const pantheon = option(C9(1), "Pantheon");
    expect(pantheon?.disabled).toBe(true);
    expect(pantheon?.getAttribute("aria-label")).toContain("list full (5/5)");

    click(removeButton(C9(1), "Azir"));
    expect(option(C9(1), "Pantheon")?.disabled).toBe(false);
    click(option(C9(1), "Pantheon"));
    expect(latest.state?.games[0].plannedPicks).toContain("pantheon");
  });

  it("disables a full opponent-pick list but restores the removed slot", () => {
    const initial = updateGamePlan(emptyBo3(), 1, {
      opponentPicks: ["ornn", "maokai", "ahri", "varus", "rell"],
    });
    mount(createElement(Harness, { initial }));

    setValue(search(THEIRS(1)), "renekton");
    const renekton = option(THEIRS(1), "Renekton");
    expect(renekton?.disabled).toBe(true);
    expect(renekton?.getAttribute("aria-label")).toContain("list full (5/5)");
    click(renekton);
    expect(latest.state?.games[0].opponentPicks).toHaveLength(5);

    click(removeButton(THEIRS(1), "Ornn"));
    expect(option(THEIRS(1), "Renekton")?.disabled).toBe(false);
    click(option(THEIRS(1), "Renekton"));
    expect(latest.state?.games[0].opponentPicks).toContain("renekton");
  });

  it("disables a full ban list, restores its capacity after removal, and describes a ban accurately", () => {
    const initial = updateGamePlan(emptyBo3(), 1, {
      priorityBans: ["aatrox", "xinzhao", "lucian", "camille", "gwen"],
    });
    mount(createElement(Harness, { initial }));

    setValue(search(BANS(1)), "renekton");
    const renekton = option(BANS(1), "Renekton");
    expect(renekton?.disabled).toBe(true);
    expect(renekton?.getAttribute("aria-label")).toContain("list full (5/5)");
    click(renekton);
    expect(latest.state?.games[0].priorityBans).toHaveLength(5);

    click(removeButton(BANS(1), "Aatrox"));
    expect(option(BANS(1), "Renekton")?.disabled).toBe(false);
    click(option(BANS(1), "Renekton"));
    expect(latest.state?.games[0].priorityBans).toContain("renekton");

    setValue(search(C9(1)), "renekton");
    const banned = option(C9(1), "Renekton");
    expect(banned?.disabled).toBe(true);
    expect(banned?.getAttribute("aria-label")).toContain("banned this game");
    expect(banned?.getAttribute("aria-label")).not.toContain("other side");
  });
});

describe("backup branch availability", () => {
  it("keeps existing branches visible and excludes their replacement from another branch", () => {
    const planned = updateGamePlan(emptyBo3(), 1, { plannedPicks: ["aatrox", "ksante"] });
    const initial = addDenialBranch(planned, 1, "aatrox", "pantheon");
    mount(createElement(Harness, { initial }));

    expect(container.textContent).toContain("If Aatrox is gone, play Pantheon");
    const selects = Array.from(container.querySelectorAll("select")).filter((select) => select.getAttribute("aria-label") !== "Filter champions by role");
    setValue(selects[0] as HTMLSelectElement, "ksante");
    const backupValues = Array.from((selects[1] as HTMLSelectElement).options).map((option) => option.value);

    expect(backupValues).not.toContain("pantheon");
    expect(latest.state?.games[0].branchIfDenied).toEqual([
      { denied: "aatrox", replaceWith: "pantheon" },
    ]);
  });
});

describe("stale backup branch selections", () => {
  it("invalidates a denied pick removed after selection and keeps Add branch disabled", () => {
    mount(createElement(Harness, { initial: createFlyQuestDemoPlan() }));
    const branchesBefore = latest.state!.games[0].branchIfDenied;
    expect(latest.state!.games[0].plannedPicks).toContain("jinx");
    const [deniedSelect, backupSelect] = Array.from(container.querySelectorAll("select")).filter((select) => select.getAttribute("aria-label") !== "Filter champions by role") as HTMLSelectElement[];
    setValue(deniedSelect, "jinx");
    setValue(backupSelect, "renekton");
    const addBranch = () => Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Add branch") ?? null;
    expect(addBranch()?.disabled).toBe(false);

    click(removeButton(C9(1), "Jinx"));
    expect(latest.state!.games[0].plannedPicks).not.toContain("jinx");
    const deniedAfter = Array.from(container.querySelectorAll("select")).find((select) => select.getAttribute("aria-label") !== "Filter champions by role") as HTMLSelectElement;
    expect(deniedAfter.value).toBe("");
    expect(addBranch()?.disabled).toBe(true);
    click(addBranch());
    expect(latest.state!.games[0].branchIfDenied).toEqual(branchesBefore);
  });
});

describe("lock eligibility in the planner", () => {
  it("disables an out-of-order lock with the earliest prerequisite and unlocks when it is satisfied", () => {
    mount(createElement(Harness, { initial: createFlyQuestDemoPlan() }));
    click(tab(2));

    const lockSecond = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.startsWith("Lock Game 2 picks"),
    );
    expect(lockSecond?.disabled).toBe(true);
    expect(container.textContent).toContain("Lock Game 1 before locking Game 2.");

    click(tab(1));
    click(Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent === "Lock Game 1 picks and advance",
    ) ?? null);

    click(tab(2));
    const eligibleLock = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.startsWith("Lock Game 2 picks"),
    );
    expect(eligibleLock?.disabled).toBe(false);
    expect(container.textContent).not.toContain("Lock Game 1 before locking Game 2.");
  });
});

describe("search lifecycle", () => {
  it("uses one search for the active list and resets it on game changes without losing picks", () => {
    mount(createElement(Harness, { initial: emptyBo3() }));

    setValue(search(C9(1)), "azi");
    click(option(C9(1), "Azir"));
    expect(search(C9(1)).value).toBe("azi");

    click(tab(2));
    expect(search(C9(2)).value).toBe("");

    setValue(search(C9(2)), "vi");
    click(tab(1));
    expect(search(C9(1)).value).toBe("");
    expect(selectedNames(C9(1))).toEqual(["Azir"]);
  });

  it("resets searches when locking auto-advances to the next game", () => {
    mount(createElement(Harness, { initial: createFlyQuestDemoPlan() }));
    setValue(search(BANS(1)), "panth");

    click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Lock Game 1 picks and advance") ?? null);

    expect(latest.state?.activeGameIndex).toBe(2);
    expect(search(C9(2)).value).toBe("");
  });
});

describe("spent champions and locked games", () => {
  function lockedPantheonGameOne(): SeriesState {
    let state = updateGamePlan(emptyBo3(), 1, {
      plannedPicks: ["pantheon", "sejuani", "azir", "jinx", "rakan"],
      opponentPicks: ["ornn", "maokai", "ahri", "varus", "rell"],
      priorityBans: ["aatrox"],
      branchIfDenied: [{ denied: "sejuani", replaceWith: "nocturne" }],
      winCondition: "Original plan",
    });
    mount(createElement(Harness, { initial: state }));
    click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Lock Game 1 picks and advance") ?? null);
    state = latest.state!;
    expect(state.lockedGames).toEqual([1]);
    return state;
  }

  it("does not let a Game 1 pick be banned, picked, or used as a backup in Game 2", () => {
    lockedPantheonGameOne();

    for (const title of [BANS(2), C9(2), THEIRS(2)]) {
      setValue(search(title), "pantheon");
      const button = option(title, "Pantheon");
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute("aria-label")).toBe("Pantheon, spent");
      click(button);
    }
    expect(latest.state?.games[1].priorityBans).toEqual([]);
    expect(latest.state?.games[1].plannedPicks).toEqual([]);

    const backup = Array.from(container.querySelectorAll("select")).filter((select) => select.getAttribute("aria-label") !== "Filter champions by role")[1] as HTMLSelectElement;
    expect(Array.from(backup.options).map((o) => o.value)).not.toContain("pantheon");
    // A Game 1 ban nobody picked stays selectable.
    setValue(search(BANS(2)), "aatrox");
    click(option(BANS(2), "Aatrox"));
    expect(latest.state?.games[1].priorityBans).toEqual(["aatrox"]);
  });

  it("renders a locked game read-only and ignores every edit attempt", () => {
    const lockedState = lockedPantheonGameOne();
    click(tab(1));
    const before = latest.state!.games[0];

    expect(selectedNames(C9(1))).toEqual(["Pantheon", "Sejuani", "Azir", "Jinx", "Rakan"]);
    expect(removeButton(C9(1), "Pantheon")?.disabled).toBe(true);
    expect(removeButton(BANS(1), "Aatrox")?.disabled).toBe(true);
    click(removeButton(BANS(1), "Aatrox"));

    setValue(search(BANS(1)), "viktor");
    expect(option(BANS(1), "Viktor")?.disabled).toBe(true);
    click(option(BANS(1), "Viktor"));

    const winCondition = container.querySelector<HTMLTextAreaElement>("#win-condition")!;
    expect(winCondition.readOnly).toBe(true);
    setValue(winCondition, "Edited after lock");

    const selects = Array.from(container.querySelectorAll("select")).filter((select) => select.getAttribute("aria-label") !== "Filter champions by role");
    expect(selects.every((s) => s.disabled)).toBe(true);
    const removeBranch = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Remove branch");
    expect(removeBranch?.disabled).toBe(true);
    click(removeBranch ?? null);

    expect(latest.state!.games[0]).toEqual(before);
    expect(latest.state!.spentChampions).toEqual(lockedState.spentChampions);

    // Navigating back to the unlocked game restores editing.
    click(tab(2));
    expect(removeButton(C9(2), "Pantheon")).toBeNull();
    setValue(search(BANS(2)), "viktor");
    expect(option(BANS(2), "Viktor")?.disabled).toBe(false);
  });
});

describe("series replacement in the desk", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline in test"))));
  });

  async function mountDesk() {
    await act(async () => {
      root.render(createElement(SeriesDesk));
    });
  }

  function loadSample() {
    click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Load sample C9 vs FlyQuest plan") ?? null);
  }

  it("resets searches on sample load, opponent change and format change after confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await mountDesk();

    setValue(search(C9(1)), "azi");
    loadSample();
    expect(confirm).not.toHaveBeenCalled(); // empty plan: nothing to lose
    expect(search(C9(1)).value).toBe("");
    expect(selectedNames(C9(1))).toEqual(["K'Sante", "Sejuani", "Azir", "Jinx", "Rakan"]);

    setValue(search(BANS(1)), "aat");
    await act(async () => {
      setValue(container.querySelector<HTMLSelectElement>("#opponent")!, "tl");
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(search(BANS(1)).value).toBe("");
    expect(selectedNames(C9(1))).toEqual([]);

    setValue(search(THEIRS(1)), "orn");
    setValue(container.querySelector<HTMLSelectElement>("#format")!, "Bo5");
    expect(search(THEIRS(1)).value).toBe("");
    expect(tab(5)).not.toBeNull();
  });

  it("keeps the existing plan when the coach cancels a destructive switch", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await mountDesk();
    loadSample();

    setValue(search(C9(1)), "azi");
    setValue(container.querySelector<HTMLSelectElement>("#format")!, "Bo5");

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(tab(4)).toBeNull();
    expect(search(C9(1)).value).toBe("azi");
    expect(selectedNames(C9(1))).toEqual(["K'Sante", "Sejuani", "Azir", "Jinx", "Rakan"]);
  });
});
