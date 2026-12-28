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
});