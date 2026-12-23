import type { HistoricalDraft } from "@/lib/types";
import { confidenceFor, SOLID_SAMPLE } from "./confidence";
import { computeHowToWin, type HowToWinInsight } from "./howToWin";

export interface WinImpactRow extends HowToWinInsight {
  lowConfidence: boolean;
  /** What the sample size counts. */
  basis: string;
  caveat?: string;
}

export interface WinImpact {
  rows: WinImpactRow[];
  /** Insights withheld because the sample is too thin. */
  hidden: number;
  draftCount: number;
}

const BASIS: Record<string, string> = {
  "g1-priority": "Game 1 drafts",
  "ban-answer": "drafts where C9 banned it",
  "fearless-later": "Game 3+ drafts",
  "c9-comfort": "drafts against this opponent",
};

/** A sentence can quote a smaller record than its headline sample, such as "1/1". */
function quotesThinRecord(detail: string): boolean {
  return [...detail.matchAll(/\d+\/(\d+)/g)].some((m) => Number(m[1]) < SOLID_SAMPLE);
}

export function buildWinImpact(drafts: HistoricalDraft[]): WinImpact {
  // Without any Game 1 drafts, howToWin falls back to all drafts but still says "Game 1".
  const hasGame1 = drafts.some((d) => d.seriesGameIndex === 1);
  const insights = computeHowToWin(drafts).filter((i) => hasGame1 || i.id !== "g1-priority");

  const rows: WinImpactRow[] = [];
  for (const insight of insights) {
    const confidence = confidenceFor(insight.count, insight.sampleSize);
    if (confidence === "hidden") continue;
    rows.push({
      ...insight,
      lowConfidence: confidence === "low" || quotesThinRecord(insight.detail),
      basis: BASIS[insight.id] ?? "drafts",
      caveat:
        insight.id === "c9-comfort"
          ? "The main-pool tag is illustrative, not live roster data."
          : undefined,
    });
  }

  return { rows, hidden: insights.length - rows.length, draftCount: drafts.length };
}
