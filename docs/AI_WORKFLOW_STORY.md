# Bonus: AI-Powered Workflow Story

**Eligible tools:** JetBrains IDEs (WebStorm / IntelliJ), JetBrains Air, AI Coding Agent Junie.

This write-up separates repository evidence from later work. It does not invent session logs.

## What the repository can support

Earlier project notes describe an intended split:

1. Fearless engine and violation tests
2. Tendency aggregation with sample sizes
3. Series Desk composition and the printable sheet

Those notes live in `.air/README.md` and `.junie/guidelines.md`. They are review rules and a suggested split. They are not a transcript, and they do not prove that a named agent produced a specific commit.

Human gates that the product still enforces:

- Bans do not spend champions. Only picks spend.
- Every displayed tendency keeps its count and sample size.
- A feasible role assignment is not a win prediction.
- Player-level GRID rows stay off the public host.

## Engineering problems that required correction

| Problem | What failed | Correction | Validation |
|---|---|---|---|
| Fearless spending | A ban-as-spent rule would remove champions that remain legal | Picks spend; bans do not | Fearless engine tests |
| Role feasibility | A full five-champion list can still leave a role uncovered | Unique champion-to-role assignment before lock | Draft composition and lock tests |
| Flex contention | Counting champions per role can overstate coverage | Bipartite matching with capacity 1 | Feasibility tests against exhaustive fixtures |
| Current Game 5 picks | Treating C9's own selections as lost resources made a legal board look uncovered | Assigned picks stay in the composition; opponent picks, bans, and spent champions stay unavailable | `tradeoff-comparison.test.ts` |
| Sparse samples | A patch filter can contain too few games for a separate ranking | The desk reports the evidence scope the model actually used | Recommendation and snapshot tests |
| Public data limits | Player rows can reconstruct restricted records | Public Players view uses labelled hypothetical roles and coach-entered profiles | Data-use notes and player panel tests |

## Tools actually evidenced

- JetBrains project configuration is committed under `.idea/`, including run configurations for development, tests, type checking, lint, build, backtest, and snapshot generation.
- Junie guidance is committed at `.junie/guidelines.md`.
- Air notes are committed at `.air/README.md`.

A read-only Junie audit in WebStorm (2026-12-29) found a small-count leak that was fixed after human review; it is summarized in `docs/JETBRAINS_EVIDENCE.md`. Two cropped WebStorm run screenshots (2026-12-31) are committed. No committed artifact holds the Junie transcript, an Air conversation, a debugger session, or an IDE inspection export. This document does not attribute later Cursor workspace edits to those tools.

The later completion and outlook corrections were made in this Cursor workspace:

- Original problem: automatic Game 5 filling replaced existing selections, and the Game 5 outlook depended on the viewed tab.
- Tool used: Cursor. WebStorm was available on the machine and was not used for this correction.
- Human review: the Graves ownership case and the tab-invariance case are locked by regression tests.
- Remaining limitation: no Junie or WebStorm session log exists for these corrections.

## Reproduce the check

1. Open the project in WebStorm or IntelliJ IDEA.
2. Run the `test` configuration, or `npm test`.
3. Run the `dev` configuration and open Overview.
4. Click **Explore Game 5 tradeoffs**, apply Kindred, undo, and print the report.
5. If an authorized Junie or Air session is recorded later, attach that session's own transcript. Do not recreate it from this summary.

## The Junie finding, end to end

- Problem: the public app must not let a reader reconstruct restricted match records from small counts.
- Tool: Junie in WebStorm, asked for a read-only audit (2026-12-29).
- Defect found: `toPublicBacktestSummary` and two other paths still published counts below five, and the existing tests did not look there.
- Human decision: suppress them rather than argue they were harmless.
- Correction: commit `8f019ea`.
- Evidence: `src/lib/data/scout-snapshot.test.ts` checks those paths, and `docs/JETBRAINS_EVIDENCE.md` records the findings.

## Readiness and preparation decision (2027-01-01)

Written with Claude Code, not with Junie or Air. Checks that changed the design:

- A brute-force reference that shares no matching, disruption or ranking code with the engine agrees with it on 1,000 seeded drafts.
- Running the production build in a browser showed the background search never answered; unit tests had not, because they run without a worker.
- Reviewing outputs showed that a swap could "remove" a breaking ban only by making it impossible, and that responses created by a swap were not being counted. Both are now scored and tested.
