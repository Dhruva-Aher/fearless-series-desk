# Competitive overhaul progress

Branch: `product-upgrade`. Base commit: `c502fa6`. Changes stay local. Nothing has been committed, pushed, or deployed.

## Completed

- Flexible-role joint completion reassigns unlocked roles after each added champion.
- A lock on a champion that is not yet picked is treated as a mandatory selection. A lock whose champion is absent from the champion list is rejected.
- Assigned champions are no longer described as depending on a backup.
- Rejected opponent actions no longer show a success message. After a Game 5 Graves ban, Opponent takes Graves is disabled.
- Role-conflict diagnosis uses the feasibility engine.
- Series Stress Test enumerates legal opponent bans and picks, returns a witness, and proposes a repair checked by the same solver.
- Local corpus build: 1,695 eligible games, 142 Cloud9 games.
- Local scouting scopes separate head-to-head, opponent-wide, Cloud9-wide, and league samples.
- Historical time travel is local-only and hides later games until reveal.
- Interaction-test timeouts were caused by combination search on large pools. Matching replaced that search.
- At 320px and 375px the draft board previously overflowed. Workflow tabs now wrap, and game tabs use two columns on small screens.

## Verification recorded

- `npm test`: 304/304 on three consecutive runs after the final layout change.
- `npm run test:draft`: 154/154.
- `npm run strategy:verify`: 59/59.
- Typecheck, lint, production build, and `git diff --check` passed.
- Node v22.24.0.
- Production browser checks covered public mode without the GRID folder, the Game 5 exercise stress/repair/undo loop, a disabled Graves action after a Game 5 ban, local scope switching from 32 to 113 games, local historical hide/reveal, the coaching report, and the listed viewports with no horizontal overflow after the layout fix.
- Game 5 interaction test stayed under the 5 second timeout: about 4.2–4.5 s in the full suite.
- Public snapshot champion names: 157. Public games: 142.
- `npm run analytics:backtest` and `npm run snapshot:generate` completed. Regenerated artifacts changed only the generation date.

## Remaining verification

Nothing was committed, pushed, or deployed.

## Limitations kept visible

- Public role pools remain illustrative or coach-entered.
- Historical recommendation results on the inspected 53-series sample remain inconclusive against simple baselines.
- A one-change stress repair can restore the tested disruption while another one-action break remains.
- The printable sheet still leaves unused space on a fresh landscape page.
- Fresh mobile Overview header at 390px is about 186px because the current-call line sits under the workflow tabs. The earlier chrome without that line was about 161px.
- No Junie session was run in this pass.
