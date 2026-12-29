# JetBrains evidence

This file records only what exists.

## Present in the repository

- `.idea/` project files
- npm run configurations, including `strategy-verify` and `corpus-build`
- `.junie/guidelines.md`
- `.air/README.md`

## Not verified in this assignment

No Junie session, JetBrains Air transcript, WebStorm inspection report, or IDE screenshot was produced during the competitive overhaul, the previous correctness pass, or this opponent-feasibility and release pass.

- Earlier terminal passes used Cursor and Grok Build.
- This pass (opponent-infeasible disruption exclusion, independent brute-force stress verifier, strict calendar/midnight-crossing league evaluation, synthetic public history fallback, and release verification) was executed by Antigravity (Gemini), not Junie, JetBrains Air, or WebStorm.
- None of this work is attributed to Junie or JetBrains Air. No session transcripts, timestamps, or screenshots were fabricated.

## Concrete Junie task ready for authentic capture

To capture genuine JetBrains/Junie development evidence without fabricating anything, open this repository in WebStorm (with Junie enabled) and run:

- **Exact prompt for Junie:**
  > "Audit `src/lib/strategy/stress.ts` and `src/lib/strategy/stress-reference.test-helper.ts` for any edge case where an opponent two-action disruption can still violate opponent-only five-role feasibility or where a repair changes disruption legality. Run `npm run strategy:verify` and `npm test`, inspect the `default Game 5 tradeoff demo` test in `src/lib/strategy/stress.test.ts`, and propose one focused improvement or additional regression case."
- **Relevant files:** `src/lib/strategy/stress.ts`, `src/lib/strategy/stress-reference.test-helper.ts`, `src/lib/strategy/stress.test.ts`, `src/lib/analytics/league-ban-eval.ts`.
- **Verification commands:** `npm run strategy:verify`, `npm test`, `npm run typecheck`.
- **Authentic screenshots worth capturing:**
  1. WebStorm running the `strategy-verify` run configuration with green test output.
  2. The real Junie prompt, response, and reviewed diff (if any change is made).
  3. WebStorm debugger stopped inside `classifyDisruption` showing `caitlyn + samira` classified as `opponent-infeasible`.
