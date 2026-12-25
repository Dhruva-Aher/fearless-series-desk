import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyScoutSummary } from "@/lib/data/scout-snapshot";
import { EvidenceChip } from "./EvidenceChip";
import { ScoutSkeleton } from "./ScoutSkeleton";
import { SelfScoutPanel } from "./SelfScoutPanel";
import { TendencyPanel } from "./TendencyPanel";
import { WinImpactPanel } from "./WinImpactPanel";

const summary = emptyScoutSummary("fly", "all");

describe("scout panel loading states", () => {
  it("renders accessible animated skeletons in all three panels while loading", () => {
    const markup = [
      renderToStaticMarkup(
        createElement(TendencyPanel, { pack: summary.pack, loading: true }),
      ),
      renderToStaticMarkup(
        createElement(WinImpactPanel, {
          impact: summary.winImpact,
          opponentName: "FlyQuest",
          loading: true,
        }),
      ),
      renderToStaticMarkup(
        createElement(SelfScoutPanel, {
          opponentName: "FlyQuest",
          scout: summary.selfScout,
          loading: true,
        }),
      ),
    ].join("");

    expect(markup.match(/role="status"/g)).toHaveLength(3);
    expect(markup.match(/aria-busy="true"/g)).toHaveLength(3);
    expect(markup.match(/motion-safe:animate-pulse/g)).toHaveLength(18);
    expect(markup).toContain("Loading scouting insights…");
  });

  it("returns each panel to its normal empty state after loading", () => {
    const markup = [
      renderToStaticMarkup(createElement(TendencyPanel, { pack: summary.pack })),
      renderToStaticMarkup(
        createElement(WinImpactPanel, {
          impact: summary.winImpact,
          opponentName: "FlyQuest",
        }),
      ),
      renderToStaticMarkup(
        createElement(SelfScoutPanel, {
          opponentName: "FlyQuest",
          scout: summary.selfScout,
        }),
      ),
    ].join("");

    expect(markup).not.toContain('role="status"');
    expect(markup).not.toContain("Loading scouting insights");
    expect(markup).toContain("No drafts in this sample.");
    expect(markup).toContain("Not enough data yet for a draft call");
    expect(markup).toContain("Not enough data yet to show a C9 pattern");
  });
});

describe("EvidenceChip confidence visuals", () => {
  it.each([
    { count: 3, sampleSize: 5, tier: "solid", color: "ok", label: "well-supported" },
    { count: 2, sampleSize: 4, tier: "low", color: "warn", label: "low confidence" },
    { count: 1, sampleSize: 5, tier: "hidden", color: "danger", label: "limited evidence" },
    { count: 2, sampleSize: 2, tier: "hidden", color: "danger", label: "limited evidence" },
    { count: 0, sampleSize: 5, tier: "hidden", color: "danger", label: "limited evidence" },
  ])(
    "uses the existing $tier confidence tier for $count/$sampleSize evidence",
    ({ count, sampleSize, tier, color, label }) => {
      const markup = renderToStaticMarkup(
        createElement(EvidenceChip, { count, sampleSize }),
      );

      expect(markup).toContain(`data-confidence="${tier}"`);
      expect(markup).toContain(`style="border-left-color:var(--${color})"`);
      expect(markup).toContain(label);
    },
  );

  it("marks contextual comparisons with no sightings as limited evidence", () => {
    const markup = renderToStaticMarkup(
      createElement(EvidenceChip, { count: 0, sampleSize: 5 }),
    );

    expect(markup).toContain("0/5");
    expect(markup).toContain("0%");
    expect(markup).toContain('data-confidence="hidden"');
  });
});

describe("ScoutSkeleton", () => {
  it("provides a reduced-motion-safe pulse placeholder", () => {
    const markup = renderToStaticMarkup(createElement(ScoutSkeleton));

    expect(markup).toContain("role=\"status\"");
    expect(markup).toContain("motion-safe:animate-pulse");
  });
});