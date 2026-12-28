# Bonus: AI-Powered Workflow Story

**Eligible tools:** JetBrains IDEs (WebStorm / IntelliJ), JetBrains Air, AI Coding Agent Junie.

## How AI accelerated this build

### 1. Fearless state machine + tests (Air / Junie)

We used agent-assisted scaffolding for the Fearless engine (`spend`, `lockGamePicks`, branch resolution) and asked Junie-style flows to generate **vitest** coverage for violation cases (re-picking spent champions). Human review rejected any rule that treated bans as spent — a common hallucinated Fearless rule.

### 2. Tendency ETL from seeded drafts

Agents drafted the aggregation layer (top bans/picks, game-index buckets, ban→answer transitions). We kept the invariant that **every UI claim shows sample size**, editing agent output whenever rates were shown without `n=`.

### 3. Series Desk UI composition

Air parallelized: one thread on the Fearless tree picker, one on the one-pager export. We reviewed diffs in the IDE, kept coach language (*priority ban, spent, pocket, answer*), and cut generic “insights hub” chrome.

### 4. Evidence folders

This repo commits `.idea/`, `.junie/guidelines.md`, and `.air/README.md`. Those files show project configuration and review rules. They are not a session log, and this write-up does not add timestamps or screenshots that are not in the repository.

## Key challenges AI helped solve

| Challenge | AI role | Human gate |
|-----------|---------|------------|
| Fearless G3 pool correctness | Generated edge-case tests | Rejected ban-as-spent implementations |
| Tendency honesty | Scaffolded aggregations | Required evidence chips on every rate |
| Demo narrative | Suggested beat sheet | Locked spine to Rivera-style series desk |

## Reproduce the story

1. Open the project in **WebStorm** or IntelliJ.
2. Run `npm test` — Fearless + tendency suites.
3. Run `npm run dev` — load **C9 vs FLY series plan**, lock G1, watch spent pool update.
4. Optionally capture a 60–90s screen recording of Air/Junie assigning the engine tests + reviewing a rejected ban-spend diff for the Devpost bonus URL.
