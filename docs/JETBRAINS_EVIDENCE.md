# JetBrains evidence

This file records only what exists.

## Present in the repository

- `.idea/` project files
- npm run configurations, including `strategy-verify` and `corpus-build`
- `.junie/guidelines.md`
- `.air/README.md`

## Authentic Junie independent audit (2026-12-29)

Executed inside **WebStorm** using **Junie** (read-only audit; no files edited by Junie):

- **Verified passing by Junie:**
  - `league-ban-eval.ts:190-232` only admits training series when `endDate < evaluated startDate`.
  - `stress-utility-eval.ts:489-551` enforces the same boundary and never reads `target.ourPicks`; `survivesFullObservedSet` (`:345-375`) evaluates the complete order-independent observed ban+pick set.
  - `stress.ts:301-318` checks opponent feasibility without reserving unlocked C9 picks; `repairOutcome` (`:413-431`) treats `invalid-disruption` and `opponent-infeasible` as non-survival.
  - Repairs retain their own `forDisruptions` (`stress.ts:471-487`), and `SeriesStressPanel.tsx:66-75` evaluates that exact set; independent reference matches (`stress-reference.test-helper.ts:239-257`).
  - `npm run strategy:verify`: passed (`12` files / `95` tests). `npm test`: passed (`54` files / `359` tests).
- **Real privacy defect discovered by Junie:**
  - `toPublicBacktestSummary` (`src/lib/data/scout-snapshot.ts:580-603`) only coarse-grained dates and leaked small numeric counts (`result.test.pick.global.top1.hits = 3` and calibration counts `1` and `2`).
  - `toPublicCompactTable` (`:265-275`) and recommendation evidence (`:425-429`) preserved `seriesCount` / `opponentSeriesCount` values `< 5` (`dig: 4`, `sen: 3`, `t100: 3`).
  - Existing tests missed both because `findSmallCounts` did not cover `backtestSummary` or `seriesCount`/`opponentSeriesCount`.
- **Human-reviewed fix applied after Junie's report:**
  - Added `sanitizePublicBacktestNode` and `< MIN_PUBLIC_GAMES` suppression for `seriesCount`/`opponentSeriesCount` in `src/lib/data/scout-snapshot.ts`.
  - Extended `findSmallCounts` and API-payload assertions in `src/lib/data/scout-snapshot.test.ts` across `backtestSummary`, `fly`, `dig`, `sen`, and `t100`.

## WebStorm run screenshots (2026-12-31)

Captured on branch `fix/champion-name-first-paint` and cropped to the Run tool window. Nothing inside the window was edited.

`strategy-inspect`: 17 valid responses, 14 survived, 3 breaking, with the Bard and Milio swaps.

![strategy-inspect output in WebStorm](jetbrains/cropped/inspector-output.png)

`strategy-verify`: 14 test files, 109 tests passed. This is the solver subset, not the full suite.

![strategy-verify results in WebStorm](jetbrains/cropped/verification-suite.png)

## Earlier passes (not attributed to Junie)

- Earlier terminal passes used Cursor and Grok Build.
- The opponent-infeasible disruption exclusion, independent brute-force stress verifier, strict calendar/midnight-crossing league evaluation, synthetic public history fallback, and `v3` stress-utility evaluation were executed by Antigravity (Gemini), not Junie, JetBrains Air, or WebStorm.
- None of that earlier work is attributed to Junie or JetBrains Air. No session transcripts, timestamps, or screenshots were fabricated.

## Complete independent Junie audit task (ready for authentic capture)

Open this repository in **WebStorm** (Node `22.x`, with **Junie** enabled) and paste this exact prompt to run a genuine independent audit (do **not** fabricate output or inject bugs):

> **Copy-paste prompt for Junie:**
>
> "Perform a strictly independent read-only audit of Fearless Series Desk (do not modify files unless you find a real defect and explain it first):
> 1. **Historical chronology & target-game leakage:** Inspect `src/lib/analytics/league-ban-eval.ts` and `src/lib/analytics/stress-utility-eval.ts`. Verify that no training series `T` with `endDate(T) >= startDate(S)` can train evaluated series `S`, and that neither `pre-series-planning` nor `between-game-coaching` ever reads `target.ourPicks` when constructing the candidate plan.
> 2. **Opponent-infeasible classification & repair eligibility:** Inspect `classifyDisruption` and `repairOutcome` in `src/lib/strategy/stress.ts` and compare against the independent verifier in `src/lib/strategy/stress-reference.test-helper.ts`. Confirm unlocked C9 `plannedPicks` are NOT reserved during opponent-only feasibility checks, and that a repair making a disruption `invalid-disruption` or `opponent-infeasible` is never counted as an ordinary survival.
> 3. **Public aggregate serialization:** Inspect `src/lib/data/scout-snapshot.ts` (`MIN_PUBLIC_GAMES`, `applyComplementarySuppression`, `toPublicBacktestSummary`, `hasSmallRatioInText`). Confirm no `1..4` numeric count, `1..4` parent/child residual, `1..4` free-text `X/Y` or `n=` token, or full `YYYY-MM-DD` match date can leak.
> 4. **Run verification & report:** Run the `strategy-verify` and `test` run configurations (or `npm run strategy:verify` and `npm test`), inspect any unexpected failure or edge case, and report your concrete findings with file paths and line numbers."

### WebStorm run configurations to execute
- `strategy-verify` (`.idea/runConfigurations/strategy-verify.xml`)
- `draft-tests` (`.idea/runConfigurations/draft-tests.xml`)
- `test` (`.idea/runConfigurations/test.xml`)
- `typecheck` (`.idea/runConfigurations/typecheck.xml`)

### Suggested debugger breakpoints
1. `src/lib/strategy/stress.ts` inside `classifyDisruption` (on `if (oppWitness)`) — inspect `caitlyn + samira` returning `outcome: "opponent-infeasible"`.
2. `src/lib/analytics/stress-utility-eval.ts` inside `runProtocol` (on `const trainingRows = ...`) — verify `target.seriesGameIndex` is strictly excluded.
3. `src/lib/data/scout-snapshot.ts` inside `applyComplementarySuppression` — inspect `t100/all (7)` vs `t100/15.17 (5)` dropping `15.17` (`residual = 2`).

### Relevant files
- `src/lib/analytics/stress-utility-eval.ts`
- `src/lib/analytics/stress-utility-eval.test.ts`
- `src/lib/analytics/league-ban-eval.ts`
- `src/lib/strategy/stress.ts`
- `src/lib/strategy/stress-reference.test-helper.ts`
- `src/lib/data/scout-snapshot.ts`
- `src/lib/data/scout-snapshot.test.ts`

### Authentic screenshots worth capturing
1. WebStorm running the `strategy-verify` run configuration with green test output.
2. The real Junie prompt, response, and any reviewed diff (if Junie finds a real defect).
3. WebStorm debugger paused in `classifyDisruption` showing `caitlyn + samira` classified as `opponent-infeasible`.
4. WebStorm terminal showing `npm run stress:utility` aggregate summary on the authorized local cache (do **not** commit `.local-cache/`).
