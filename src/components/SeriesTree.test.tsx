import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { registerChampionName } from "@/lib/data/champions";
import { createEmptySeries } from "@/lib/fearless/engine";
import { ChampionPickerOptions, SeriesTree } from "./SeriesTree";

describe("SeriesTree champion choices", () => {
  it("keeps curated champions grouped and hides registered-only buttons until searched", () => {
    registerChampionName("registered_filter_target_test", "Filter Target Champion");

    const markup = renderToStaticMarkup(
      createElement(ChampionPickerOptions, {
        search: "",
        state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
        gameIndex: 1,
        listKey: "plannedPicks",
        selected: [],
        onToggle: () => undefined,
      }),
    );

    expect(markup).toContain("Top");
    expect(markup).toContain("Aatrox");
    expect(markup).not.toContain("Filter Target Champion");
  });

  it("narrows rendered buttons with a case-insensitive name substring", () => {
    registerChampionName("registered_filter_target_test", "Filter Target Champion");
    registerChampionName("registered_filter_other_test", "Unrelated Champion");

    const markup = renderToStaticMarkup(
      createElement(ChampionPickerOptions, {
        search: "fIlTeR tArGeT",
        state: createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
        gameIndex: 1,
        listKey: "plannedPicks",
        selected: [],
        onToggle: () => undefined,
      }),
    );

    expect(markup).toContain("Filter Target Champion");
    expect(markup).toContain("Other (seen in match data)");
    expect(markup).not.toContain("Aatrox");
    expect(markup).not.toContain("Unrelated Champion");
  });

  it("lists registered-only champions in the alphabetized backup selector", () => {
    registerChampionName("registered_backup_test", "Aatroxian Backup");
    const state = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    const markup = renderToStaticMarkup(
      createElement(SeriesTree, { state, onChange: () => undefined }),
    );

    expect(markup).toContain(
      '<option value="registered_backup_test">Aatroxian Backup</option>',
    );
    expect(markup.indexOf(">Aatrox</option>")).toBeLessThan(
      markup.indexOf(">Aatroxian Backup</option>"),
    );
    expect((markup.match(/type="search"/g) ?? [])).toHaveLength(3);
    expect(markup).toContain('aria-label="Search Game 1 priority bans"');
    expect(markup).toContain('aria-label="Search Game 1 C9 picks"');
    expect(markup).toContain('aria-label="Search Game 1 opponent picks"');
  });
});