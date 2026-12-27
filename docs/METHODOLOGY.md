# Methodology — Fearless Series Desk

## Problem

Cloud9 LoL coaching prep for Fearless series still fragments across spreadsheets, VODs, and memory. Game 1 plans break when champions are spent; Game 3–5 answers need opponent tendencies **with sample sizes**, not vibes.

## Approach

1. **Normalize drafts** into a GRID-shaped `HistoricalDraft` model (picks, bans, side, patch, series game index, spent-entering).
2. **Compute tendencies** as frequency tables with explicit `count / sampleSize` evidence chips, split by Fearless game index.
3. **Treat the series as first-class state** — a Fearless state machine spends picked champions across G1→G5 (bans do not spend).
4. **Gate every plan through C9 pool tags** (main / pocket / none) so empty playability plans are red-flagged before lock-in.
5. **Export a one-pager** coaches can print or share — bans, picks, win conditions, branches, spent watchlist.

## Fearless rules (implementation)

- Champions **picked** in a series game are unavailable for the remainder of the series for either side.
- **Bans do not** remove champions from the Fearless pool.
- Locking G*n* spends **both sides' picks** into `spentChampions` and advances the active game index.
- Planned picks that collide with the spent pool are blocked at lock time and highlighted as pool stress.

## Tendency definitions

| Signal | Definition |
|--------|------------|
| Priority bans | Frequency of champion in opponent ban list |
| Priority picks | Frequency of champion in opponent pick list |
| Blind / early priority | Heuristic: first two picks in their draft |
| Ban → pick set | Same-game pick co-occurrence in drafts where we banned one of their priority picks; not an ordered next-pick prediction (sample = times we banned that champ, min n=2) |
| G3+ shift notes | Compare G1 vs G3+ pick rates; call out rises ≥ 15pp when samples exist |

## Recommendation evidence and uncertainty

The `Right now` panel describes opponent pick and ban behavior separately. Its target is **whether a champion appears in the opponent's picks or bans for the game**, not which action happens next; normalized records preserve each team's action order but not the complete cross-team draft sequence.

For a champion and target event, the raw rate is `observed / all drafts`. The opportunity-adjusted pick denominator is the number of drafts where the champion was not in `spentEntering` and survived both teams' first three bans. The ban denominator is the number of drafts where the champion was not Fearless-spent entering the game. Ban opportunities are game-level, not individual turns: the normalized records do not retain cross-team ban-turn order, so the system does not claim that every opponent ban slot was legally available. Both adjusted and raw counts are returned; neither denominator silently replaces the other. The evidence builder rejects observations exceeding its defined opportunity count rather than fabricating a rate.

The rate estimate uses a beta-binomial empirical-Bayes mean:

`posterior mean = (x + k × m) / (n + k)`

Here `x/n` is the scoped observed event rate, `m` is a broader-scope parent estimate, and `k` is the validation-selected prior strength. The C9 cross-opponent baseline is smoothed toward the aggregate event rate. Opponent all-game, patch, game-index, and patch-by-game estimates borrow from complementary scopes; each parent excludes the target child scope so the same matches are not counted once as prior evidence and again as target evidence. Context is used when it has eligible observations; otherwise the result falls back to broader evidence, and the source and fallback are exposed.

The panel displays a 95% Wilson interval around the **observed scoped rate**, alongside the beta-smoothed estimate. The interval is not a posterior interval, calibrated forecast, confidence that a recommendation will help, or estimate of win probability. The labels “narrow interval” (Wilson half-width ≤12 percentage points), “moderate interval” (≤22 points), and “wide interval” (larger) are presentation bands only; they are not significance thresholds. A “smoothed estimate favors this behavior” means the point estimate is at least 50%, not that the event is calibrated to occur at that rate. A lower Wilson bound above the upper cross-opponent baseline bound is only a conservative historical-preference screen, not a significance test. The engine abstains for locked games, unavailable candidates, missing observations, and candidates that do not clear either rule.

Current picks, bans, spent champions, and locked-game status are checked before candidate ranking using the Fearless legality engine. Selecting a champion changes eligibility, not historical counts. The historical win comparisons in `WinImpactPanel` are observational associations; they do not establish that banning a champion causes a higher win rate. No causal ban value is claimed.

## Walk-forward evaluation

Run `npm run analytics:backtest` after making the authorized GRID starter available locally. It writes aggregate-only `src/lib/data/backtest-summary.json` and `docs/BACKTEST.md`; `npm run snapshot:generate` re-runs the chronology-based validation to embed the selected prior in the production snapshot. No match-level rows or IDs are written to those artifacts.

The evaluator groups `matchId` values by their `-g1`…`-g5` series suffix. For a target series, its entire history is held out before Game 1; for later games, only earlier completed games in that same series are added to training. Other training series must have an earlier calendar date. Different series on the same date are excluded from each other because only dates, not timestamps, are normalized. The validation split chooses among prior strengths 2, 5, 10, and 20 by candidate-level Brier score; the later chronological test split is not used to tune that value.

Targets are game-level pick-set membership and game-level ban-set membership, reported separately. Models receive the same legal candidates and available history: global availability-adjusted frequency, opponent frequency, opponent game-index frequency, recent ten-series frequency, the legacy raw-rate/count-threshold method, and the hierarchical estimator. Results include top-1/3/5 hit rates, precision at K, MRR, candidate and call coverage, precision when the system makes a headline call, Brier score, calibration bins, per-game/per-opponent breakdowns, and seeded series-cluster bootstrap intervals for top-1. Set-hit metrics are not next-pick prediction metrics, optimal-draft evaluations, or coach-value estimates.

The present evaluation has only 53 C9 matchup series and a 12-series untouched test period; it is not enough to establish robust differences or calibration. The current backtest did **not** show the hierarchical method outperforming the simple baselines on top-1/headline accuracy. Even a lower Brier score is descriptive, dominated by the candidate-level event base rate, and does not by itself establish coaching usefulness. See `docs/BACKTEST.md` for the generated counts and direct baseline comparison. There are no player/role assignments, no player-specific estimates, and no opponent history outside Cloud9 matchups in this data. Side is present historically but not modeled because the active planner does not currently identify the upcoming side.

## Data provenance

The desk prefers official hackathon GRID LoL event files from a local clone of `stl-hackathon-2026-grid-starter` (`src/lib/grid/local-files.ts`). It keeps the last `includesFullState` series snapshot, maps `draftActions` through `src/lib/grid/map.ts`, and shows match count plus date range. Live GRID (`GRID_API_KEY`) is optional. Seeded drafts in `src/lib/data/drafts.ts` remain the offline fallback. GRID files stay outside this repository.

## What this is not

- Not a live winrate orb or pick-ban ML predictor (saturated vs 2025 winner + commercial tools).
- Not a generic analytics dashboard — the demo spine is opponent load → tendencies with *n* → Fearless tree → pool stress → one-pager.
