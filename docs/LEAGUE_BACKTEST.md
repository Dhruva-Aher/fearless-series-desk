# Local league ban-set evaluation

This evaluation uses the authorized local corpus. It is not published as match rows. The public recommendation backtest remains the previously inspected 142-game Cloud9 sample in `docs/BACKTEST.md`.

## Target

For each evaluated team-game, rank five champions and measure how many of that team's five actual bans appear in the ranked five. This is game-level ban-set coverage. It is not next-action Top-5 accuracy, and it is not comparable to published action-level results from other projects.

Training uses only strictly earlier calendar dates. History is frozen at the start of each evaluation date and updated only after every observation on that date has been scored. Games from the same series, and different series on the same date, cannot train the ranker that scores them.

The first 290 dated series, through 2025-05-10, are warmup. Series on the cutoff date are not evaluated. After that date closes, their observations may train later dates.

## Result

Regenerated 2026-12-29 after the date-frozen correction. 2,206 team-game decisions. Eighteen games on the warmup cutoff date, 2025-05-10, were held out of scoring. Eight team records with incomplete ban sets were skipped.

| Ranker | Ban-set coverage | Series-bootstrap 95% interval | Top-1 ban appeared in the actual ban set |
|---|---:|---:|---:|
| League-wide earlier bans | 15.7% | 14.9%–16.5% | 16.7% |
| Same-team earlier bans | 19.3% | 18.3%–20.2% | 25.3% |
| Same team, last 15 games | 24.0% | 23.0%–25.0% | 31.6% |

The intervals resample evaluated series 800 times with seed 20261229. They describe sampling variation on this local split. They are not a claim about the next draft.

Previous same-day-updating figures were 15.6%, 20.6%, and 26.4%. The corrected team and recent-team figures are lower because later games on a date no longer see earlier games from that date. The league-wide figure moved from 15.6% to 15.7% because series on the warmup cutoff date now enter later training after that date closes; they still are not scored.

Recent team frequency covered more of the later ban sets than the league baseline on this local split. That is a descriptive ranking result. It does not establish a next-draft prediction, a coaching intervention effect, or a match-win improvement.

## Scope check

On the same local corpus, FlyQuest versus all local teams is 113 games. FlyQuest versus Cloud9 is 32 games. Those populations are kept separate in the desk.
