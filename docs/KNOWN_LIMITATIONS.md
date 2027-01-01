# Known limitations

- Role pools used by the public desk are illustrative champion-role tags or coach-entered lists. They are not a live Cloud9 or opponent roster.
- Authorized GRID player rows are loaded only when the official data folder is present on the local machine. The public deployment does not include those rows.
- Observed pick frequency is not mastery, comfort, or expected win probability.
- Historical recommendation comparisons on the inspected 53-series sample do not establish a reliable predictive advantage over simple frequency baselines.
- The previously inspected chronological split is not an untouched holdout.
- Joint coverage counts filled future role slots. Two feasible plans can still differ in remaining options, contested champions, and flex contention.
- An explicit off-meta override can lock a Fearless-legal draft that the configured pools cannot assign to five roles. The override does not repair the role assignment.
- Opponent role information is unknown when no pool is configured. In that case lock checks Fearless rules and does not invent opponent roles.
- Champion portraits load from a local Data Dragon 16.24.1 cache, then the official CDN. If both fail, the desk falls back to a text mark.
- Loading authorized local GRID player rows in a production `next start` process exhausted the default Node heap on this machine. The same load completed when the process was started with a 4 GB heap. The public host does not load those rows.
- Public player identities are hypothetical role labels. They are not Cloud9 or opponent roster records.
- The Game 5 exercise is a labelled hypothetical plan, not a historical Cloud9 series.
- The local league corpus contains 1,695 eligible games, but the public host still publishes only the Cloud9 aggregate snapshot.
- Local scouting scopes can separate opponent-versus-Cloud9, opponent-versus-all-local-teams, Cloud9-versus-all-local-teams, and the league team-game baseline. Those scopes are unavailable on the public host.
- A local series-closed walk-forward ban-set check (`v3`, preventing midnight-crossing and overlapping series from leaking) found recent team frequency covering 23.9% of later bans in a five-name list, against 15.7% for the league baseline. Same-team coverage is 19.2%. Series-bootstrap 95% intervals on that split (2,204 decisions) are 22.9%–25.0%, 14.9%–16.4%, and 18.2%–20.1%. That target is game-level ban-set coverage, not next-action accuracy. Fourteen series spanned multiple calendar dates; 19 games in series starting on the warmup cutoff date were not scored.
- Historical time travel over real matches requires the authorized local GRID folder and a local corpus build. In public mode, the desk provides an independently authored fictional **Synthetic historical exercise** (zero GRID records) plus a baseline comparison computed strictly from the already-committed 142-game Cloud9 aggregate snapshot.
- Opponent-infeasible disruption combinations (where the opponent cannot complete its own five-role composition) are excluded from valid attack counts and tracked separately.
- A retrospective stress-utility check abstained on later Cloud9 games because those historical picks are outside the illustrative role tags.
- `completedFirst` objective flags in the local end state are not exclusive, so they are not shown as first-dragon control.
- Series stress-test survival counts are scenario counts. A bounded two-action search is labelled as bounded.
- When the open game lists are full and earlier games are still unlocked, later games are tested as a projection that treats earlier planned picks as spent. A repair that makes a disruption structurally invalid or opponent-infeasible is labelled as preventing that disruption rather than counted as an ordinary survival.
- No Junie, JetBrains Air, or WebStorm inspection session was executed during this overhaul or the follow-up correctness and release pass.

## Ban watchlist and exposure score

- The on-screen watchlist has no validated accuracy on the app's inputs. It does nothing with same-series behaviour unless the coach records the opponent's actual bans.
- The exposure score weights observed ban counts by role consequences. It is not calibrated and is not a probability.

## Small-count suppression

- Champion selection counts from 1 to 4 are withheld, so the deployed history models see those cells as unknown. The committed backtest summary was computed before this suppression and has not been recomputed.
- Earlier commits of the public snapshot still contain the unsuppressed cells.
- Readiness is asked in the resilience exercise. The answers also restrict that plan's draft board, stress panel and report, and apply only to the role pools they were given for.
- Practice is searched exactly up to two champion-roles, over at most the first eight marked "needs practice". It says nothing about how long practice takes or whether it will succeed.
- The preparation decision is verified mathematically (independent brute-force comparison), not against real matches or real coaches.
- The readiness list covers champion-roles whose loss alone would worsen the recommendation. Two substitutes that only matter together are not listed.
- On an Apple M2 in Node the comparison takes under 0.2 s for the worked example at one opponent action and about 6 s at two actions with eight practice items. Browsers vary: before the search was cached, a regular Chrome window ran it about seven times slower than Node.
