/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import scoutSnapshot from "@/lib/data/scout-snapshot.json";
import backtestSummary from "@/lib/data/backtest-summary.json";
import { scoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { SeriesDesk } from "./SeriesDesk";

vi.mock("./SeriesTree", () => ({
  SeriesTree: ({ state }: { state: { patch: string } }) => createElement("p", { "data-testid": "draft-target-patch" }, state.patch),
}));
vi.mock("./OnePager", () => ({ OnePager: () => null }));
vi.mock("./PoolStress", () => ({ PoolStress: () => null }));
vi.mock("./TendencyPanel", () => ({ TendencyPanel: () => null }));
vi.mock("./WinImpactPanel", () => ({ WinImpactPanel: () => null }));
vi.mock("./SelfScoutPanel", () => ({ SelfScoutPanel: () => null }));

describe("SeriesDesk scouting filter state", () => {
  let container: HTMLDivElement | undefined;
  let root: Root | undefined;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
    vi.unstubAllGlobals();
  });

  it("keeps All patches independent from the draft target patch", async () => {
    const payload = scoutSnapshotApiPayload(scoutSnapshot, "fly", backtestSummary);
    expect(payload).not.toBeNull();
    const response = {
      ok: true,
      json: async () => payload,
    } as Response;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(SeriesDesk));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const select = container.querySelector<HTMLSelectElement>("#patch");
    const targetPatch = container.querySelector<HTMLElement>('[data-testid="draft-target-patch"]')?.textContent;
    expect(select?.value).toBe("all");
    expect(targetPatch).toBeTruthy();
    expect(container.textContent).toContain(`Current series read · Game 1 · All patches`);

    const specificPatch = [...(select?.options ?? [])].find((option) => option.value !== "all")?.value;
    expect(specificPatch).toBeTruthy();
    await act(async () => {
      if (!select || !specificPatch) return;
      select.value = specificPatch;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain(`Current series read · Game 1 · Patch ${specificPatch}`);
    expect(container.querySelector<HTMLElement>('[data-testid="draft-target-patch"]')?.textContent).toBe(targetPatch);

    await act(async () => {
      if (!select) return;
      select.value = "all";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("Current series read · Game 1 · All patches");
    expect(container.querySelector<HTMLElement>('[data-testid="draft-target-patch"]')?.textContent).toBe(targetPatch);
  });

  it("preserves synthetic history selection when switching away from Scouting and back", async () => {
    const payload = scoutSnapshotApiPayload(scoutSnapshot, "fly", backtestSummary);
    expect(payload).not.toBeNull();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/history")) {
        return {
          ok: true,
          json: async () => ({ available: false, reason: "Public mode." }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => payload,
      } as Response;
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(SeriesDesk));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const tab = (id: string) =>
      container?.querySelector<HTMLButtonElement>(`button[data-workspace="${id}"]`);

    await act(async () => {
      tab("scouting")?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const selectOpponent = () =>
      Array.from(container?.querySelectorAll("select") ?? []).find((el) =>
        Array.from(el.options).some((opt) => opt.value === "redline"),
      );

    expect(selectOpponent()?.value).toBe("northbridge");
    await act(async () => {
      const select = selectOpponent();
      expect(select).toBeTruthy();
      if (!select) return;
      select.value = "redline";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(selectOpponent()?.value).toBe("redline");

    await act(async () => {
      tab("overview")?.click();
    });
    await act(async () => {
      tab("scouting")?.click();
    });
    expect(selectOpponent()?.value).toBe("redline");
  });
});
describe("SeriesDesk readiness", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("applies a coach's answer to the stress panel as well as the card", { timeout: 30_000 }, async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) } as Response));
    vi.stubGlobal("confirm", () => true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const button = (label: string, scope: ParentNode = container) =>
      [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label));
    const click = async (target: HTMLButtonElement | undefined) => {
      expect(target).toBeDefined();
      await act(async () => {
        target!.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    const stressPanel = () => container.querySelector("#stress-heading")!.closest("section")!.textContent ?? "";

    await act(async () => root.render(createElement(SeriesDesk)));
    await click(button("Compare resilience repair (TL)"));
    const card = () => container.querySelector('section[aria-label="Resilience-improving coaching comparison"]')!;
    await click(button("Run counterfactual search", card()));
    const before = stressPanel();
    expect(container.querySelector('[data-testid="readiness-note"]')).toBeNull();

    const group = card().querySelector('[aria-label="Readiness for Bard, support"]')!;
    await click(button("Can’t play", group));
    expect(container.querySelector('[data-testid="readiness-note"]')?.textContent).toBe("Readiness applied: excluding Bard support.");
    expect(stressPanel()).not.toBe(before);

    await click(button("✓ Can’t play", card().querySelector('[aria-label="Readiness for Bard, support"]')!));
    expect(container.querySelector('[data-testid="readiness-note"]')).toBeNull();
    expect(stressPanel()).toBe(before);

    await act(async () => root.unmount());
    container.remove();
  });
});
