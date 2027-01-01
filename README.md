# Fearless Series Desk

**Cloud9 × JetBrains — Sky's The Limit Hackathon 2026 · Category 2 (LoL)**

Modular Fearless draft organizer for Cloud9 LoL coaching: opponent pick/ban tendencies with sample sizes, G1–G5 series tree, C9 pool stress, and a printable series one-pager.

## Can your players actually do it?

In the Game 5 exercise, mark each champion-role as stage-ready, needs practice or can't play. The answers change the role pools the solver matches against, and the desk compares keeping the plan, changing an earlier pick, practising up to two champion-roles, or both. Every option is scored on the same opponent responses, plus any the change makes newly possible. Unanswered means unconfirmed, not ready.

The worked example shows why it matters: Karma → Milio (or Bard) protects Game 5 only if the support can play **both** Bard and Milio.

A draft simulator shows what is legal now. This desk also asks whether a plan still works after the opponent's next ban and after your own players' limits, and what to change if it does not.

Checked on every pull request: type check, lint, unit and interaction tests, build, and a browser run of the demo above against the production build (`npm run e2e`, needs a local Chrome).

## Quick start

```bash
npm install
# Official GRID files stay outside this repo. Clone once:
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
git -C ../stl-hackathon-2026-grid-starter sparse-checkout set meta lol
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Click **Explore Game 5 tradeoffs** for the series decision, or **Load sample C9 vs FlyQuest plan** for a Bo3 board.

The desk reads local GRID LoL event files when that folder exists. Do not copy `.zst`, `.jsonl`, or extracted GRID tables into this repository.

```bash
npm test      # Fearless engine + tendency tests
npm run build # production build
```

## Features

- **Opponent tendencies** — priority bans/picks, blind/early priorities, ban→answer transitions, Fearless G3+ shift notes; every rate shows `count/sampleSize`
- **Fearless series tree** — plan bans/picks per game; locking spends **both sides' picks** for the rest of the series (bans do not spend)
- **C9 pool stress** — main / pocket / none tags flag unplayable plans
- **Series one-pager** — print/export for Discord or paper
- **Series scenario simulator** — compare *use now / preserve / they take it / ban* for one champion; future role coverage uses unique-champion bipartite matching (see `docs/PRODUCT.md`)
- **Role-feasible drafts** — a complete composition must assign five distinct champions to five roles. A Fearless-legal draft with no jungler cannot be locked unless the coach turns on the explicit off-meta override
- **Game 5 exercise** — two role-feasible Game 1 junglers, Sejuani and Kindred, leave different Game 5 jungle options under the labelled hypothetical pools
- **Player scouting (local only)** — roster-joined player/champion history with labelled, inferred roles; built only from the authorized local GRID folder and never published in the snapshot
- **GRID drafts** — official local event files first, live `GRID_API_KEY` second, seeded offline drafts if neither is available

## How we verified the coaching engine

Rather than treating draft validation as a black box, we audited and fixed real analytical and privacy failures with independent tests:

1. **Impossible opponent disruptions** — Default Game 5 stress testing (budget 2) counted 4 opponent-infeasible picks (`Caitlyn+Samira`, `Graves+Kindred`, `Graves+Nidalee`, `Kindred+Nidalee`) as attacks against Cloud9. Fixed in [`stress.ts`](src/lib/strategy/stress.ts) (`118/68/50` → **`114` valid / `68` survived / `46` breaking / `4` excluded**) and cross-checked against an independent zero-production-import brute-force verifier ([`stress-reference.test-helper.ts`](src/lib/strategy/stress-reference.test-helper.ts)).
2. **Midnight-crossing historical leakage** — Date-frozen league evaluation let 14 multi-date pro series train on their own Game 1. Replaced with strict calendar validation and a series-closed rule (`endDate(T) < startDate(S)`) in [`league-ban-eval.ts`](src/lib/analytics/league-ban-eval.ts) (`2,206` → `2,204` decisions; same-team `19.3%` → `19.2%`, recent-team `24.0%` → `23.9%`).
3. **Public snapshot reconstruction & differencing leaks** — Suppressed scopes with `n < 5`, applied complementary suppression (`t100/15.17`, `lyon` `G3`/`recent`, 5 `decayed` tables), stripped thin free-text `X/Y` and `n=1..4` patterns, and coarsened all public dates (including `backtestSummary`) to 4-digit year only in [`scout-snapshot.ts`](src/lib/data/scout-snapshot.ts) (`142` → `140` published games across `8` opponents).
4. **Illegal synthetic Fearless drafts** — Fixed reused picks, ban/pick collisions, cross-game spent bans, and invalid Bo3 scores in [`synthetic.ts`](src/lib/history/synthetic.ts); enforced by exhaustive tests in [`synthetic.test.ts`](src/lib/history/synthetic.test.ts).
5. **Honest historical utility audit (`v3`)** — Built a strictly pre-series, series-closed retrospective stress-utility evaluator ([`stress-utility-eval.ts`](src/lib/analytics/stress-utility-eval.ts)) that excludes initially infeasible plans, evaluates all baselines strictly pre-observation, and verifies repairs against the complete order-independent observed ban/pick set. With `28.2%` unknown lane roles, only `3/44` (`6.8%`) between-game decisions (`0/44` pre-series) start feasible, and **`0/3` repairs survived the full observed set** (retracting an earlier single-hit `v2` result; see [`docs/HISTORICAL_UTILITY.md`](docs/HISTORICAL_UTILITY.md)).

Full evidence and accurate tool attribution (Cursor, Grok Build, Antigravity/Gemini; **no fabricated Junie logs**) live in [`docs/JUDGING_EVIDENCE.md`](docs/JUDGING_EVIDENCE.md) and [`docs/JETBRAINS_EVIDENCE.md`](docs/JETBRAINS_EVIDENCE.md).

## JetBrains materials in this repository

The repository contains JetBrains project configuration under `.idea/`, Junie guidance in `.junie/guidelines.md`, and Air notes in `.air/README.md`. Those files support opening and running the project with JetBrains tools. They are not, by themselves, a session log.

A read-only Junie audit was run in WebStorm on 2026-12-29. It found a small-count leak in the public snapshot, which was then fixed after human review (`8f019ea`); the findings are summarized in [`docs/JETBRAINS_EVIDENCE.md`](docs/JETBRAINS_EVIDENCE.md). The full Junie transcript, an Air conversation, debugger screenshots and IDE inspection exports are not committed. Later interface work in this workspace is not attributed to Junie, Air, or a JetBrains IDE. See `docs/JUDGING_EVIDENCE.md` and `docs/AI_WORKFLOW_STORY.md`.

## Docs

- [Methodology](docs/METHODOLOGY.md) — approach & Fearless assumptions
- [Demo script](docs/DEMO_SCRIPT.md) — under-three-minute walkthrough
- [Judging evidence](docs/JUDGING_EVIDENCE.md) — what can be verified
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Coaching study protocol](docs/validation/PROTOCOL.md) — paper versus desk; not yet run
- [JetBrains screenshot checklist](docs/JETBRAINS_CAPTURE.md) — captures still to be taken
- [AI workflow story](docs/AI_WORKFLOW_STORY.md) — bonus prize write-up

## License

MIT — see [LICENSE](LICENSE).

## Disclaimer

Champion/team names are used for esports coaching analysis context. This is an unofficial fan/hackathon tool, not affiliated with Riot Games beyond permitted hackathon use of official GRID data when connected. Seeded demo data is illustrative.
