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
- When role pools are supplied, a complete game can be locked only if five distinct champions can be assigned to five distinct roles. Champion count is not role feasibility. An explicit off-meta override can lock a Fearless-legal draft that those pools cannot assign; the override does not make the composition role-feasible.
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

The `Right now` panel displays separate pick and ban rankings. Its target is **whether a champion appears in the opponent's pick or ban set for the game**, not the next cross-team action; the normalized records do not preserve full pick/ban turn order. A ranked shortlist is historical set-membership evidence, not an optimal draft or a calibrated forecast. The interface says “highest-ranked,” not “most likely,” and separates opponent-specific preference signals into a watchlist rather than mixing preference lift into likelihood ranking.

Three denominators are kept distinct. Raw game frequency is `games with event / all games` and matches the unconditional full-game set-membership target. The pre-draft-available behavior rate uses games where the champion was not `spentEntering`; for picks, this is **not** the probability that a pick will occur before the target game's bans, nor does it mean the champion survived those bans. A separate descriptive pick-opportunity rate excludes Fearless-spent games and champions present in either side's first three bans. Ban opportunities exclude Fearless-spent games but are game-level rather than ban-turn-level because complete cross-team ban order is unavailable. Counts are returned with each denominator. The evidence schema also records whether the event and opportunity occurred in the same independent series; repeated games within a series are not treated as independent series for evidence-quality labeling.

The predefined candidate set compares the old hierarchical ranking and ranking ablations with opponent-wide raw frequency, Fearless-not-spent frequency, opponent frequency smoothed toward leave-opponent-out C9 history, the latest ten dated opponent series, fixed 10-series-half-life decay, game-index partial pooling, patch partial pooling, a fixed contextual blend, and a fixed equal-weight baseline. Opponent-all, patch, and game aggregates are calculated directly from the source records to avoid adding overlapping patch/game cells and inflating their denominators. Game-specific estimates shrink toward the opponent's **other game-index** records; patch estimates shrink toward the opponent's **other-patch** records, falling back to the leave-opponent-out population rate where the complement is empty. Fixed blend components are correlated views of overlapping history; their average is a predefined ranking heuristic, not a joint posterior or an independent-evidence calculation. `k=10` pseudo-games, equal weights, and the 10-series half-life are fixed experiment candidates, not claimed-optimal constants.

The historical-preference watchlist is separate: it requires the opponent event in at least three independent series and the opponent's 95% Wilson lower bound to exceed the cross-opponent population Wilson upper bound, using series incidence. This is a conservative exploratory screen, **not** a significance test. Evidence labels use the series-level Wilson interval width; they describe sample precision, not probability of an event or confidence that a coaching action will help. Model scores are not presented as calibrated probabilities. Brier scores are reported only for estimates whose denominator matches the unconditional game-level target; availability-conditional estimates are not passed off as unconditional probabilities.

Current picks, bans, Fearless-spent champions, and locked-game status are filtered through the draft legality rules before ranking. Removing a planned selection restores eligibility without mutating historical counts. The historical win comparisons in `WinImpactPanel` are observational associations; they do not establish that banning a champion causes a higher win rate. No causal ban value is claimed.

## Walk-forward evaluation

Run `npm run analytics:backtest` after making the authorized GRID starter available locally. It writes aggregate-only `src/lib/data/backtest-summary.json` and `docs/BACKTEST.md`. `npm run snapshot:generate` embeds the generated production model configuration alongside the aggregate scouting evidence. No match-level rows or IDs are written to those artifacts.

The evaluator groups `matchId` values by their `-g1`…`-g5` suffix. For each outer target series, every other series must have an earlier calendar date; different series on the same date are excluded because exact timestamps are unavailable. For an in-series later game, only earlier completed games from that same series are added. The primary metric is Top-3 hit rate on game-level set membership; MRR and a predefined simplicity order break ties. Each outer series selects its model from the previous eight series, with a minimum 20-series history before outer evaluation. Picks and bans select independently. A second selector restricted to the predefined simple-model family is evaluated in parallel and is the production selection rule; it prevents the more complex candidate family from overriding a simpler method without evidence. The fixed ablations and the nested selection process are both reported. Series-cluster bootstrap intervals preserve within-series dependence for paired metrics.

The previously published 31/10/12 split is retained in `docs/BACKTEST.md` and labeled **previously inspected**, not untouched; it must not be used for further tuning and then described as an independent test. The simple-model comparison family was broadened after an initial exploratory nested run to include the already-tested smoothed and time-decayed frequency candidates. Therefore the final nested figures are development evidence, not independent confirmation, and repeated development against this same 53-series dataset means they are not a genuinely unseen future test. Shortlist overlap is not coaching impact. See `docs/BACKTEST.md` for exact counts, coverage, fixed-model ablations, paired intervals, and the current deployment configuration. These data cover C9-vs-opponent matchups, lack player/role identities, and do not support player-specific estimates. Side is present historically but is not modeled because the active planner does not identify the upcoming side.

## Data provenance

The desk prefers official hackathon GRID LoL event files from a local clone of `stl-hackathon-2026-grid-starter` (`src/lib/grid/local-files.ts`). It keeps the last `includesFullState` series snapshot, maps `draftActions` through `src/lib/grid/map.ts`, and shows match count plus date range. Live GRID (`GRID_API_KEY`) is optional. Seeded drafts in `src/lib/data/drafts.ts` remain the offline fallback. GRID files stay outside this repository.

## What this is not

- Not a live winrate orb or pick-ban ML predictor (saturated vs 2025 winner + commercial tools).
- Not a generic analytics dashboard — the demo spine is opponent load → tendencies with *n* → Fearless tree → pool stress → one-pager.
