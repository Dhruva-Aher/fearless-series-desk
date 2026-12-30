import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import committedSnapshot from "./scout-snapshot.json";
import backtestSummary from "./backtest-summary.json";
import {
  buildOpponentScoutSummaries,
  buildScoutSnapshot,
  MIN_PUBLIC_GAMES,
  PUBLIC_SUPPRESSED_MESSAGE,
  scoutSnapshotApiPayload,
} from "./scout-snapshot";

function draft(
  patch: string,
  seriesGameIndex: 1 | 3,
  championId: string,
  date = "2025-01-01",
  id = `${patch}-${seriesGameIndex}-${date}`,
): HistoricalDraft {
  return {
    matchId: id,
    opponentId: "fly",
    patch,
    date,
    seriesGameIndex,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [championId],
    opponentPicks: [championId],
    spentEntering: [],
  };
}

function findFullDates(value: unknown, path = ""): Array<{ path: string; value: string }> {
  const found: Array<{ path: string; value: string }> = [];
  if (typeof value === "string") {
    if (/\b\d{4}-\d{2}-\d{2}\b/.test(value)) found.push({ path, value });
    return found;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => found.push(...findFullDates(item, `${path}[${index}]`)));
    return found;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      found.push(...findFullDates(entry, path ? `${path}.${key}` : key));
    }
  }
  return found;
}

const GAME_COUNT_KEYS = new Set(["count", "sampleSize", "draftCount", "matchCount"]);

const SMALL_COUNT_KEYS = new Set([
  "count",
  "sampleSize",
  "draftCount",
  "matchCount",
  "seriesCount",
  "opponentSeriesCount",
  "hits",
  "headlineHits",
  "decisions",
  "candidateObservations",
]);

function findSmallCounts(value: unknown, path = "", keys: ReadonlySet<string> = SMALL_COUNT_KEYS): string[] {
  const hits: string[] = [];
  if (!value || typeof value !== "object") return hits;
  if (Array.isArray(value)) {
    value.forEach((item, index) => hits.push(...findSmallCounts(item, `${path}[${index}]`, keys)));
    return hits;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (
      keys.has(key)
      && typeof entry === "number"
      && entry > 0
      && entry < MIN_PUBLIC_GAMES
    ) {
      hits.push(`${path}.${key}=${entry}`);
    } else if (entry && typeof entry === "object") {
      hits.push(...findSmallCounts(entry, path ? `${path}.${key}` : key, keys));
    }
  }
  return hits;
}

function findSmallRatiosInText(value: unknown, path = ""): string[] {
  const hits: string[] = [];
  if (typeof value === "string") {
    for (const match of value.matchAll(/\b(\d+)\/(\d+)\b/g)) {
      const numerator = Number(match[1]);
      const denominator = Number(match[2]);
      if (
        (numerator > 0 && numerator < MIN_PUBLIC_GAMES)
        || (denominator > 0 && denominator < MIN_PUBLIC_GAMES)
      ) {
        hits.push(`${path}=${match[0]}`);
      }
    }
    return hits;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => hits.push(...findSmallRatiosInText(item, `${path}[${index}]`)));
    return hits;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      hits.push(...findSmallRatiosInText(entry, path ? `${path}.${key}` : key));
    }
  }
  return hits;
}

function findSmallSampleText(value: unknown, path = ""): string[] {
  const hits: string[] = [];
  if (typeof value === "string") {
    for (const match of value.matchAll(/\bn\s*=\s*([1-4])\b/gi)) {
      hits.push(`${path}=${match[0]}`);
    }
    return hits;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => hits.push(...findSmallSampleText(item, `${path}[${index}]`)));
    return hits;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      hits.push(...findSmallSampleText(entry, path ? `${path}.${key}` : key));
    }
  }
  return hits;
}

describe("aggregate GRID snapshot", () => {
  it("applies complementary suppression to parent/child patch scopes and strips exact dates", () => {
    expect(MIN_PUBLIC_GAMES).toBe(5);
    expect(PUBLIC_SUPPRESSED_MESSAGE).toBe("Not enough games to show publicly (n<5)");

    // 7 total games: 5 on 15.17, 2 on 15.3 (residual = 2 -> 15.17 must also be suppressed!)
    const t100Drafts = [
      draft("15.17", 1, "viktor", "2025-01-01", "d1"),
      draft("15.17", 1, "viktor", "2025-01-02", "d2"),
      draft("15.17", 1, "viktor", "2025-01-03", "d3"),
      draft("15.17", 1, "viktor", "2025-01-04", "d4"),
      draft("15.17", 1, "viktor", "2025-01-05", "d5"),
      draft("15.3", 1, "viktor", "2025-02-01", "d6"),
      draft("15.3", 1, "viktor", "2025-02-02", "d7"),
    ];
    const t100Summaries = buildOpponentScoutSummaries("fly", t100Drafts);
    expect(t100Summaries.all.pack.matchCount).toBe(7);
    expect(t100Summaries["15.3"]).toBeUndefined();
    expect(t100Summaries["15.17"]).toBeUndefined();
    expect(findSmallCounts(t100Summaries)).toEqual([]);
    expect(findFullDates(t100Summaries)).toEqual([]);

    // 10 total games: 5 on 15.1, 5 on 15.2 (residual = 0 -> both kept)
    const balancedDrafts = [
      draft("15.1", 1, "viktor", "2025-01-01", "b1"),
      draft("15.1", 1, "viktor", "2025-01-02", "b2"),
      draft("15.1", 1, "viktor", "2025-01-03", "b3"),
      draft("15.1", 1, "viktor", "2025-01-04", "b4"),
      draft("15.1", 1, "viktor", "2025-01-05", "b5"),
      draft("15.2", 1, "viktor", "2025-02-01", "b6"),
      draft("15.2", 1, "viktor", "2025-02-02", "b7"),
      draft("15.2", 1, "viktor", "2025-02-03", "b8"),
      draft("15.2", 1, "viktor", "2025-02-04", "b9"),
      draft("15.2", 1, "viktor", "2025-02-05", "b10"),
    ];
    const balancedSummaries = buildOpponentScoutSummaries("fly", balancedDrafts);
    expect(balancedSummaries.all.pack.matchCount).toBe(10);
    expect(balancedSummaries["15.1"].pack.matchCount).toBe(5);
    expect(balancedSummaries["15.2"].pack.matchCount).toBe(5);
    expect(findSmallCounts(balancedSummaries)).toEqual([]);
    expect(findFullDates(balancedSummaries)).toEqual([]);

    // Small overall opponent scope (<5 games) must also be suppressed
    const smallOpponent = buildOpponentScoutSummaries("fly", [draft("15.1", 1, "viktor", "2025-01-01", "s1")]);
    expect(smallOpponent).toEqual({});
  });

  it("serializes only allowlisted aggregate summaries and closes differencing leaks", () => {
    const flyDrafts = [
      draft("15.1", 1, "viktor", "2025-01-01", "f1"),
      draft("15.1", 1, "viktor", "2025-01-02", "f2"),
      draft("15.1", 1, "viktor", "2025-01-03", "f3"),
      draft("15.1", 1, "viktor", "2025-01-04", "f4"),
      draft("15.1", 1, "viktor", "2025-01-05", "f5"),
      draft("15.2", 1, "viktor", "2025-03-01", "f6"),
    ];
    const loudDrafts: HistoricalDraft[] = [
      { ...draft("15.3", 1, "ahri", "2025-04-01", "l1"), opponentId: "loud" },
      { ...draft("15.3", 3, "ahri", "2025-04-02", "l2"), opponentId: "loud" },
    ];
    const snapshot = buildScoutSnapshot(
      [
        { opponentId: "fly", drafts: flyDrafts },
        { opponentId: "loud", drafts: loudDrafts },
      ],
      { viktor: "Viktor", ahri: "Ahri" },
      "2026-12-25",
      20,
      {
        method: "nested-chronological-top3-v1",
        pickModel: "opponent-raw",
        banModel: "opponent-raw",
        selectionMetric: "top3-hit-then-mrr-then-simplest",
        selectedFromSeries: 8,
        trainedThrough: "2026-10-03",
      },
    );
    const payload = scoutSnapshotApiPayload(snapshot, "fly");
    const serialized = JSON.stringify(snapshot);

    // totalGames equals published opponents only (loud n=2 excluded so total - fly cannot leak loud)
    expect(snapshot.totalGames).toBe(6);
    expect(snapshot.opponentCount).toBe(1);
    expect(snapshot.opponents.loud).toBeUndefined();
    // fly/15.1 (n=5) is also suppressed because 6 - 5 = 1 < 5
    expect(snapshot.opponents.fly["15.1"]).toBeUndefined();
    expect(snapshot.opponents.fly["15.2"]).toBeUndefined();
    expect(snapshot.recommendationDataset.populationByOpponent.loud).toBeUndefined();
    expect(snapshot.recommendationDataset.byOpponent.loud).toBeUndefined();
    expect(snapshot.recommendationDataset.byOpponent.fly.byPatch["15.1"]).toBeUndefined();
    expect(snapshot.recommendationDataset.byOpponent.fly.byPatch["15.2"]).toBeUndefined();
    expect(snapshot.recommendationModelConfig.trainedThrough).toBe("2026");

    expect(payload?.source).toBe("aggregate-snapshot");
    expect(payload?.summaries.all.pack.opponentId).toBe("fly");
    expect(payload?.summaries["15.1"]).toBeUndefined();
    expect(payload?.summaries["15.2"]).toBeUndefined();
    expect(payload?.recommendationEvidence.method).toBe("fearless-opportunity-counts-v3");
    expect(payload?.recommendationEvidence.population.draftCount).toBe(0);
    expect(payload?.recommendationEvidence.byPatch["15.2"]).toBeUndefined();
    expect(payload?.recommendationPriorStrength).toBe(20);
    expect(payload?.summaries.all.recommendationPriorStrength).toBe(20);
    expect(serialized).not.toMatch(/"(?:matchId|ourPicks|opponentPicks|ourBans|opponentBans|spentEntering)"/);
    expect(serialized).not.toContain('"drafts"');
    expect(serialized).not.toContain('"players"');
    expect(findSmallCounts(snapshot.opponents)).toEqual([]);
    expect(findSmallCounts(snapshot.recommendationDataset)).toEqual([]);
    expect(findFullDates(snapshot.opponents)).toEqual([]);
    expect(findFullDates(snapshot.recommendationDataset)).toEqual([]);
    expect(findFullDates(snapshot.recommendationModelConfig)).toEqual([]);
    expect(scoutSnapshotApiPayload(snapshot, "loud")).toBeNull();
    expect(scoutSnapshotApiPayload(snapshot, "unknown")).toBeNull();
  });

  it("applies runtime complementary suppression to the committed snapshot API payload", () => {
    const t100Payload = scoutSnapshotApiPayload(committedSnapshot, "t100");
    expect(t100Payload).not.toBeNull();
    // t100/all (7) - t100/15.17 (5) = 2 -> complementary suppression drops 15.17
    expect(t100Payload!.summaries["15.17"]).toBeUndefined();
    expect(t100Payload!.recommendationEvidence.byPatch["15.17"]).toBeUndefined();
    expect(findSmallCounts(t100Payload!.summaries)).toEqual([]);
    expect(findSmallRatiosInText(t100Payload!.summaries)).toEqual([]);
    expect(findFullDates(t100Payload!.summaries)).toEqual([]);

    const lyonPayload = scoutSnapshotApiPayload(committedSnapshot, "lyon");
    expect(lyonPayload).not.toBeNull();
    // lyon all=30; G1=11, G2=10, G3=6 leaves residual 3 -> G3 dropped leaving residual 9
    expect(lyonPayload!.recommendationEvidence.byGameIndex[3]).toBeUndefined();
    expect(lyonPayload!.recommendationEvidence.byGameIndex[1]?.draftCount).toBe(11);
    expect(lyonPayload!.recommendationEvidence.byGameIndex[2]?.draftCount).toBe(10);
    // lyon all=30 vs recent=28 leaves residual 2 -> recent suppressed
    expect(lyonPayload!.recommendationEvidence.recent.draftCount).toBe(0);
    expect(lyonPayload!.recommendationEvidence.recent.byChampion).toEqual({});
    // lyon all=30 vs decayed effectiveDraftWeight=22.822 leaves residual ~7.178 >= 5 -> kept
    expect(lyonPayload!.recommendationEvidence.decayed.effectiveDraftWeight).toBeGreaterThan(0);
    expect(findSmallCounts(lyonPayload!.summaries)).toEqual([]);
    expect(findSmallRatiosInText(lyonPayload!.summaries)).toEqual([]);
    expect(findSmallSampleText(lyonPayload!.summaries)).toEqual([]);
    expect(findFullDates(lyonPayload!.summaries)).toEqual([]);

    // dig all=9 vs decayed effectiveDraftWeight=8.352 leaves residual ~0.648 < 5 -> decayed suppressed
    const digPayload = scoutSnapshotApiPayload(committedSnapshot, "dig");
    expect(digPayload).not.toBeNull();
    expect(digPayload!.recommendationEvidence.decayed.effectiveDraftWeight).toBe(0);
    expect(digPayload!.recommendationEvidence.decayed.byChampion).toEqual({});
    expect(findSmallSampleText(digPayload!.summaries)).toEqual([]);

    // fly/all g1-priority (5/10) drops thin "C9 won 3/5 ... and 2/5 without it." sentence while keeping 5/10
    const flyPayload = scoutSnapshotApiPayload(committedSnapshot, "fly", backtestSummary);
    expect(flyPayload).not.toBeNull();
    expect(flyPayload!.backtestSummary?.nested.deploymentModelConfig.trainedThrough).toBe("2026");
    expect(findFullDates(flyPayload!.backtestSummary)).toEqual([]);
    // Junie audit regression: no 1..4 counts in backtestSummary OR seriesCount/opponentSeriesCount across API payloads,
    // and dependent rates must be withheld alongside suppressed counts (never { hits: 0, rate: 0.0857 }).
    expect(findSmallCounts(flyPayload!.backtestSummary)).toEqual([]);
    const pickGlobal = flyPayload!.backtestSummary?.result.test.pick.global as unknown as Record<string, unknown>;
    expect(pickGlobal.top1).toBeUndefined();
    expect(pickGlobal.headlineHits).toBeUndefined();
    expect(pickGlobal.headlinePrecision).toBeUndefined();
    expect(pickGlobal.precisionAt1).toBeUndefined();
    for (const opp of ["fly", "dig", "sen", "t100"]) {
      const oppPayload = scoutSnapshotApiPayload(committedSnapshot, opp, backtestSummary);
      expect(oppPayload).not.toBeNull();
      expect(findSmallCounts(oppPayload!.recommendationEvidence)).toEqual([]);
      expect(findSmallCounts(oppPayload!.backtestSummary)).toEqual([]);
    }
    const g1Row = flyPayload!.summaries.all.winImpact.rows.find((row) => row.id === "g1-priority");
    expect(g1Row).toBeDefined();
    expect(g1Row!.detail).toContain("Rumble appears in 50% of Game 1 drafts (n=10).");
    expect(g1Row!.detail).not.toMatch(/3\/5|2\/5/);
    // fly/16.10 gameIndexShiftNotes with (n=1) and (n=3) are dropped
    expect(flyPayload!.summaries["16.10"].pack.gameIndexShiftNotes).toEqual([]);
    expect(findSmallCounts(flyPayload!.summaries)).toEqual([]);
    expect(findSmallRatiosInText(flyPayload!.summaries)).toEqual([]);
    expect(findSmallSampleText(flyPayload!.summaries)).toEqual([]);
    expect(findFullDates(flyPayload!.summaries)).toEqual([]);
  });

  it("committed scout-snapshot.json has no 1..4 counts, no differencing leaks, and no full match dates", () => {
    // (a) No count/sampleSize/draftCount/matchCount in 1..4 in committed JSON;
    // API payload additionally strips seriesCount/opponentSeriesCount/backtest small counts (tested above).
    expect(findSmallCounts(committedSnapshot.opponents, "", GAME_COUNT_KEYS)).toEqual([]);
    expect(findSmallCounts(committedSnapshot.recommendationDataset, "", GAME_COUNT_KEYS)).toEqual([]);

    // (b) No parent/child residual in 1..4 anywhere
    const residualLeaks: string[] = [];
    const checkResidual = (label: string, parent: number, children: number[]) => {
      if (children.length === 0) return;
      const sum = children.reduce((a, b) => a + b, 0);
      const residual = parent - sum;
      if (residual > 0 && residual < MIN_PUBLIC_GAMES) {
        residualLeaks.push(`${label} (parent=${parent}, sum=${sum}, residual=${residual})`);
      }
    };

    const oppAllTotals = Object.values(committedSnapshot.opponents)
      .map((patches) => patches.all?.pack.matchCount ?? 0);
    checkResidual("totalGames vs opponents", committedSnapshot.totalGames, oppAllTotals);

    for (const [opp, patches] of Object.entries(committedSnapshot.opponents)) {
      const parentN = patches.all?.pack.matchCount ?? 0;
      const childNs = Object.entries(patches)
        .filter(([patch]) => patch !== "all")
        .map(([, summary]) => summary.pack.matchCount);
      checkResidual(`opponents.${opp}.all vs patches`, parentN, childNs);

      for (const [patch, summary] of Object.entries(patches)) {
        for (const field of ["topBans", "topPicks", "blindPriorities"] as const) {
          for (const row of summary.pack[field]) {
            const splits = Object.values(row.byGameIndex).filter(Boolean) as Array<{ count: number; sampleSize: number }>;
            checkResidual(
              `opponents.${opp}.${patch}.${field}.${row.championId}.sampleSize`,
              row.sampleSize,
              splits.map((s) => s.sampleSize),
            );
            checkResidual(
              `opponents.${opp}.${patch}.${field}.${row.championId}.count`,
              row.count,
              splits.map((s) => s.count),
            );
          }
        }
      }
    }

    for (const [opp, bucket] of Object.entries(committedSnapshot.recommendationDataset.byOpponent)) {
      const parentN = bucket.opponentAll.draftCount;
      checkResidual(
        `recommendationDataset.${opp}.recent`,
        parentN,
        bucket.recent && bucket.recent.draftCount > 0 ? [bucket.recent.draftCount] : [],
      );
      checkResidual(
        `recommendationDataset.${opp}.decayed`,
        parentN,
        bucket.decayed && bucket.decayed.effectiveDraftWeight > 0 ? [bucket.decayed.effectiveDraftWeight] : [],
      );
      checkResidual(
        `recommendationDataset.${opp}.byPatch`,
        parentN,
        Object.values(bucket.byPatch).map((t) => t.draftCount),
      );
      checkResidual(
        `recommendationDataset.${opp}.byGameIndex`,
        parentN,
        Object.values(bucket.byGameIndex).filter(Boolean).map((t) => t!.draftCount),
      );
      for (const [patch, games] of Object.entries(bucket.byPatchAndGame)) {
        const parentPatchN = (bucket.byPatch as Record<string, { draftCount: number } | undefined>)[patch]?.draftCount ?? 0;
        checkResidual(
          `recommendationDataset.${opp}.byPatchAndGame.${patch}`,
          parentPatchN,
          Object.values(games ?? {}).filter(Boolean).map((t) => (t as { draftCount: number }).draftCount),
        );
      }
    }
    expect(residualLeaks).toEqual([]);

    // (c) No full YYYY-MM-DD dates in match-derived fields
    expect(findFullDates(committedSnapshot.opponents)).toEqual([]);
    expect(findFullDates(committedSnapshot.recommendationDataset)).toEqual([]);
    expect(findFullDates(committedSnapshot.recommendationModelConfig)).toEqual([]);

    // (d) No free-text X/Y ratios with numerator or denominator in 1..4
    expect(findSmallRatiosInText(committedSnapshot.opponents)).toEqual([]);
    expect(findSmallRatiosInText(committedSnapshot.recommendationDataset)).toEqual([]);
    expect(findSmallRatiosInText(committedSnapshot.recommendationModelConfig)).toEqual([]);

    // (e) No free-text n=1..4 sample sizes
    expect(findSmallSampleText(committedSnapshot.opponents)).toEqual([]);
    expect(findSmallSampleText(committedSnapshot.recommendationDataset)).toEqual([]);
    expect(findSmallSampleText(committedSnapshot.recommendationModelConfig)).toEqual([]);
  });
});
describe("public evidence cell suppression", () => {
  const snapshot = committedSnapshot as unknown as import("./scout-snapshot").ScoutSnapshot;
  // Tuple: pick, unavailable, ban, unavailable, preDraft, pickSeries, unavail, banSeries, unavail.
  const tables = () =>
    Object.keys(snapshot.opponents).flatMap((opponent) => {
      const evidence = scoutSnapshotApiPayload(snapshot, opponent)?.recommendationEvidence;
      if (!evidence) return [];
      return [
        evidence.population,
        evidence.recent,
        evidence.opponentAll,
        ...Object.values(evidence.byPatch),
        ...Object.values(evidence.byGameIndex),
        ...Object.values(evidence.byPatchAndGame).flatMap((games) => Object.values(games)),
      ];
    });

  it("publishes no count between 1 and 4 in any nested table", () => {
    const leaked = tables()
      .flatMap((table) => Object.values(table!.byChampion))
      .flatMap((tuple) => [...tuple])
      .filter((value) => value > 0 && value < MIN_PUBLIC_GAMES);
    expect(tables().length).toBeGreaterThan(8);
    expect(leaked).toEqual([]);
  });

  it("gives withheld counts no opportunities, including decayed dependants", () => {
    const evidence = scoutSnapshotApiPayload(snapshot, "tl")!.recommendationEvidence;
    for (const [championId, tuple] of Object.entries(evidence.opponentAll.byChampion)) {
      const decayed = evidence.decayed.byChampion[championId];
      if (tuple[1] === evidence.opponentAll.draftCount) {
        expect([tuple[0], tuple[5], decayed?.picks ?? 0, decayed?.pickOpportunities ?? 0]).toEqual([0, 0, 0, 0]);
      }
      if (tuple[3] === evidence.opponentAll.draftCount) {
        expect([tuple[2], tuple[7], decayed?.bans ?? 0, decayed?.banOpportunities ?? 0]).toEqual([0, 0, 0, 0]);
      }
    }
  });

  it("cannot be undone by subtracting child scopes from the parent", () => {
    for (const opponent of Object.keys(snapshot.opponents)) {
      const evidence = scoutSnapshotApiPayload(snapshot, opponent)?.recommendationEvidence;
      if (!evidence) continue;
      for (const [championId, parent] of Object.entries(evidence.opponentAll.byChampion)) {
        for (const [countAt, unavailableAt] of [[0, 1], [2, 3]]) {
          if (parent[unavailableAt] === evidence.opponentAll.draftCount) continue;
          for (const scopes of [Object.values(evidence.byPatch), Object.values(evidence.byGameIndex)]) {
            const published = scopes.reduce((sum, t) => sum + (t!.byChampion[championId]?.[countAt] ?? 0), 0);
            const residual = parent[countAt] - published;
            expect(residual === 0 || residual >= MIN_PUBLIC_GAMES).toBe(true);
          }
        }
      }
    }
  });

  it("keeps the committed snapshot free of small cells", () => {
    const dataset = snapshot.recommendationDataset!;
    const committed = [
      ...Object.values(dataset.populationByOpponent),
      ...Object.values(dataset.byOpponent).flatMap((b) => [b.opponentAll, b.recent, ...Object.values(b.byPatch)]),
    ];
    const leaked = committed
      .flatMap((table) => Object.values(table.byChampion))
      .flatMap((tuple) => [...tuple])
      .filter((value) => value > 0 && value < MIN_PUBLIC_GAMES);
    expect(leaked).toEqual([]);
  });
});
