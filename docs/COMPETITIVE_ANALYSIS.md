# Competitive analysis

Internal development note. Do not copy this comparison into the public coaching application.

Research date: 2026-12-29. A second pass re-read the public Devpost pages, the official rules, DraftLab's published backtest JSON, and the public READMEs for the overlapping verification repositories. Competitor metrics below are self-reported unless a public artifact was opened and the number was read from that artifact. Reported numbers are not treated as independently reproduced unless stated. The live competitor apps were not re-benchmarked in this pass.

Official judging criteria, read from the hackathon rules: Technological Implementation, Design, Potential Impact, Quality of the Idea, and Presentation. The rules state that the criteria are equally weighted. Tie-break uses the first applicable criterion, then the next.

## Draft Room

- Sources: https://devpost.com/software/draft-room-1ghsv2 , https://github.com/chinesepowered2/hack-c9-draftroom , https://hack-c9-draftroom.vercel.app , methodology at `docs/methodology.md`.
- Verified from public pages: the Devpost page and methodology document describe a GRID pipeline, offline web app, and a published holdout table. The live app was not re-benchmarked in this pass.
- Self-reported claims: 1,697 licensed GRID games, 745 series, 44 teams, 282 players, held-out accuracy 68.1%, log loss 0.622 against Elo 0.627, 30+ Junie runs, 270 tests.
- Data: official GRID starter, aggregates only in the public app, according to their data-policy description.
- Method: recency-weighted tendencies, role inference from positions, win model versus Elo. Their own methodology says Elo accuracy on the holdout was 0.693, higher than the full model's 0.681.
- Coaching workflow: scout, draft copilot, series planner, macro maps, printable sheet, historical replay.
- JetBrains evidence: Junie log, PyCharm MCP notes, WebStorm inspect, Qodana. These are repository claims, not re-run here.
- Where this project is stronger: joint role completion, explicit hypothetical-versus-historical separation, and a stress test that returns a mathematical witness and a repair.
- Where this project is weaker: league-wide public coverage, player comfort pools, jungle pathing, and documented Junie volume.
- Response: keep the public host on permitted aggregates; add local league ingestion; do not invent a win model.

## Fearless Forecast

- Sources: https://devpost.com/software/fearless-forecast , https://github.com/ToukoUrsin/fearless-forecast , https://hk-cloud9.fly.dev/
- Verified from the Devpost page: the submission describes a draft linter, a historical LYON example, and an IntelliJ plugin. The plugin was not installed or executed here.
- Self-reported claims: 65.2% five-name ban coverage versus 57.0% baseline, +8.2 points, CI +6.3 to +10.0, 494 held-out team-games, 139 series.
- Data: GRID drafts plus later public records, according to the submission. Not re-derived here.
- Method: ban reranker evaluated on held-out 2026 team-games. The page itself says ranks are frequencies, not promises, and that the gain is concentrated in names 4 and 5.
- Coaching workflow: spell-check a plan, warn on likely bans, one-click swaps, replay the next real game.
- JetBrains evidence: claimed IntelliJ/PyCharm plugin and Junie tasks. Not independently run.
- Where this project is stronger: role feasibility and series repair, not only ban likelihood.
- Where this project is weaker: no IDE plugin, and the public historical demonstration is still thinner.
- Response: local historical time-travel that hides later games, plus an original stress-test demonstration. Do not copy their LYON/Vi sequence.

## DraftLab

- Sources: https://devpost.com/software/draftlab , https://github.com/Shine-5705/draftlab , https://shine-5705.github.io/draftlab/ , https://shine-5705.github.io/draftlab/data/backtest.json
- Verified: the public backtest JSON was opened again in this pass. It reports N=13,597 held-out actions, 270 series, model Top-5 51.6% (interval 50.8–52.6), strongest listed baseline 41.3% (interval 40.5–42.7). Those figures were read from the published file. The model was not retrained here. The target is next-action ranking on Leaguepedia drafts, not our game-level set membership task.
- Self-reported claims: 909 Leaguepedia games, 56 teams, 21 events, no GRID data.
- Method: walk-forward next-action ranking with legal candidate sets and series grouping. The page distinguishes this target from other projects' targets.
- Coaching workflow: scouting, series planner, draft room, replay, printed prep sheet.
- JetBrains evidence: WebStorm inspection reports described in the submission.
- Where this project is stronger: constrained completion and plan repair under Fearless role limits.
- Where this project is weaker: public historical coverage, next-action validation, and CI evidence.
- Response: keep our inspected 142-game backtest labelled as inspected; do not compare its game-level set target with DraftLab's action-level Top-5.

## DraftCI

- Sources: https://github.com/Ananya6Daitkar/Draft , https://draftci-strategy-lab.bronzyvine1024.chatgpt.site
- Verified from the README: the project describes checkpoint verification, Hall witnesses, repairs, and bounded opponent search. The live demo was not exercised end to end in this pass.
- Self-reported claims: GRID-backed hypothetical checkpoints improved from 129/133 to 133/133. The README says these measure role feasibility, not win probability.
- Data: local GRID aggregates; public profiles described as non-raw.
- Coaching workflow: blueprint, crash test, witness, repair, war room.
- JetBrains evidence: README describes a Junie CLI session and an independent review. Not re-run here.
- Overlap: role matching, Hall witnesses, and repairs are no longer unique by themselves.
- Response: multi-game series stress testing, unlocked-plan disruption, minimum-change repair, and historical replay kept separate from hypothetical pools.

## STL

- Sources: https://devpost.com/software/stl-sky-s-the-limit
- Verified from the Devpost page only. No public repository was confirmed in this pass.
- Self-reported claims: 1,739 games, 745 series, 17,340 picks, 45 teams, macro dossiers, walk-forward validation.
- Where this project is weaker: macro scouting depth, heatmaps, and dossier coverage.
- Response: local first-blood and objective-first fields only where the GRID end state contains them. No heatmap from a single end-state position.

## Other public repositories

These were read as public READMEs. Submission status was not confirmed.

- Fifth Seat: https://github.com/EazyHood/fifth-seat — joint ten-seat matching and Hall surplus on a fictional workbook. No GRID data claimed.
- Tactrune: https://github.com/nirmitmangal/tactrune — Hall certificates, repairs, local GRID importer. Public demo described as synthetic.
- FearlessPulse: https://github.com/syk808/fearless-pulse — draft simulator and macro importer. README says the bundled series are synthetic.
- FEARLESS DESK: https://github.com/wjsghk7664/cloud9-fearless-draft — claims 10,002 matches from non-GRID sources. Not verified.
- Fearless Draft Lab: https://github.com/stkao891112/lol-fearless-draft-lab — Draft Debt scoring and printable sheet. GRID described as local.

## Our previous public baseline

- Public snapshot: 142 Cloud9 games, 53 series, tracked opponents only.
- Local GRID scan in this pass found the same 142 Cloud9 games. The smaller public sample is the Cloud9 slice, not a failed read of the starter files.
- Local corpus rebuild: 745 series files, 727 valid series, 1,695 eligible games, 53 organizations, 282 unique player identifiers, 142 Cloud9 games. Details are in `docs/DATA_QUALITY.md`. Those rows stay in `.local-cache/` and are not committed.
- A retrospective stress-utility check abstained on 44 of 44 later Cloud9 games because the historical picks are outside the illustrative role tags. That check is not evidence of coaching impact.

## Original response implemented

1. Correct flexible-role completion and shared conflict diagnosis.
2. Authoritative opponent actions that cannot report success after a rejected selection.
3. Series Stress Test: smallest tested opponent disruption, witness, and repair, labelled as scenario survival.
4. Local league corpus and historical time-travel when authorized files are present.
5. Local scopes that keep head-to-head, opponent-wide, Cloud9-wide, and league populations separate, with first-blood, exclusive first-tower, and inferred jungle-champion associations.
6. Public application remains usable without GRID files and does not name competitors.
