# Local league ban-set evaluation

This evaluation uses the authorized local corpus. It is not published as match rows. The public recommendation backtest remains the previously inspected 142-game Cloud9 sample in `docs/BACKTEST.md`.

## Target

For each evaluated team-game, rank five champions and measure how many of that team's five actual bans appear in the ranked five. This is game-level ban-set coverage. It is not next-action Top-5 accuracy, and it is not comparable to published action-level results from other projects.

Training uses a strict calendar-date validator and a series-closed chronological policy. For each series S, `startDate(S)` is its earliest valid game date and `endDate(S)` is its latest valid game date. A training series T is eligible to train the ranker evaluating series S if and only if `endDate(T) < startDate(S)`. Games from the same series (including the 14 series crossing midnight UTC), different series on the same date, and overlapping multi-day series cannot train the ranker that scores them.

The first 290 dated series, through 2025-05-10, are warmup. Series starting on or before the cutoff date are not evaluated. After a series fully concludes (`endDate(T) < startDate(S)`), its observations enter later training.

## Result

Regenerated 2026-12-29 after strict calendar validation and the series-closed chronological correction (`local-league-ban-set-walk-forward-v3-series-closed`). 2,204 team-game decisions across 727 valid series (1,695 eligible games). Fourteen series spanned multiple calendar dates (midnight UTC). Nineteen games belonging to series starting on the warmup cutoff date, 2025-05-10, were held out of scoring. Eight team records with incomplete ban sets were skipped. Zero invalid or unknown dates and zero inconsistent-date series occurred in this rebuild. Regeneration was verified deterministic across reversed input order.

| Ranker | Ban-set coverage | Series-bootstrap 95% interval | Top-1 ban appeared in the actual ban set |
|---|---:|---:|---:|
| League-wide earlier bans | 15.7% | 14.9%–16.4% | 16.7% |
| Same-team earlier bans | 19.2% | 18.2%–20.1% | 25.2% |
| Same team, last 15 games | 23.9% | 22.9%–25.0% | 31.6% |

The intervals resample evaluated series 800 times with seed 20261229. They describe sampling variation on this local split. They are not a claim about the next draft.

Previous date-frozen v2 figures (before closing midnight-crossing series) were 15.7%, 19.3%, and 24.0% across 2,206 decisions (18 warmup-cutoff games held out). Earlier same-day-updating figures were 15.6%, 20.6%, and 26.4%. Closing series across midnight reduced same-team coverage by 0.1 pp and recent-team coverage by 0.1 pp by removing two decisions and preventing multi-day series from training on themselves.

Recent team frequency covered more of the later ban sets than the league baseline on this local split. That is a descriptive ranking result. It does not establish a next-draft prediction, a coaching intervention effect, or a match-win improvement.

## Scope check

On the same local corpus, FlyQuest versus all local teams is 113 games. FlyQuest versus Cloud9 is 32 games. Those populations are kept separate in the desk.
