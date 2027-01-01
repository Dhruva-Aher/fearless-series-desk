# JetBrains screenshot checklist

**Status: steps 2 and 3 captured on 2026-12-31 (see JETBRAINS_EVIDENCE.md). Steps 1, 4 and 5 are still open.** Take each one from a real run in WebStorm. Do not edit or recreate output. Save them to `docs/jetbrains/` and list them in [JETBRAINS_EVIDENCE.md](JETBRAINS_EVIDENCE.md) with the date and commit.

Before capturing, close the Database tool window and any tab showing `.local-cache`, `.env` or GRID files.

| # | Do this in WebStorm | The screenshot must show | File |
|---|---|---|---|
| 1 | Set a breakpoint on the first line inside `stressTestPlan` in `src/lib/strategy/stress.ts`, then **Debug** the `strategy-inspect` run configuration | The paused line, the call stack, and `budget` and `pools` in Variables | `debug-solver.png` |
| 2 | Continue to the end | The inspector output: 17 valid, 14 survived, 3 breaking, and the Karma → Bard and Karma → Milio swaps | `inspector-output.png` |
| 3 | **Run** the `strategy-verify` run configuration | The passing test tree with its totals | `verification-suite.png` |
| 4 | Open the Git log at commit `8f019ea` | The commit and its changed files (the fix made after the Junie audit) | `junie-fix-commit.png` |
| 5 | Open the Junie tool window, if the 2026-12-29 audit is still in its history | The original prompt and the finding about small counts | `junie-audit.png` |

If the breakpoint in step 1 is not hit, open `src/lib/strategy/stress.test.ts` and debug a test from its gutter icon instead.

For step 5, only capture the original session. If it is gone, skip it: a new run is a different audit and must be labelled with its own date.
