# Local league ban-set evaluation

This evaluation uses the authorized local corpus. It is not published as match rows. The public recommendation backtest remains the previously inspected 142-game Cloud9 sample in `docs/BACKTEST.md`.

## Target

For each evaluated team-game, rank five champions and measure how many of that team's five actual bans appear in the ranked five. This is game-level ban-set coverage. It is not next-action Top-5 accuracy, and it is not comparable to published action-level results from other projects.

Training uses only earlier calendar dates. The first 290 dated series, through 2025-05-10, are warmup. Later series on a date that is not strictly after the warmup cutoff are excluded.

## Result

2,206 team-game decisions.

| Ranker | Ban-set coverage | Top-1 ban appeared in the actual ban set |
|---|---:|---:|
| League-wide earlier bans | 15.6% | 17.0% |
| Same-team earlier bans | 20.6% | 26.8% |
| Same team, last 15 games | 26.4% | 35.7% |

Recent team frequency covered more of the later ban sets than the league baseline on this local split. That is a descriptive ranking result. It does not establish a next-draft prediction, a coaching intervention effect, or a match-win improvement.

## Scope check

On the same local corpus, FlyQuest versus all local teams is 113 games. FlyQuest versus Cloud9 is 32 games. Those populations are kept separate in the desk.
