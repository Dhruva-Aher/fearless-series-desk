# Retrospective historical stress-utility evaluation

Generated 2026-12-29 from the authorized local Cloud9 player-game corpus (`.local-cache/c9-player-games.json`, gitignored). No raw match rows, player names, exact match dates, or series IDs are published here.

## Methodology (`retrospective-stress-utility-v2-series-closed`)

- **Role pools:** Built strictly from prior completed series (`endDate(T) < startDate(S)`). No illustrative pools are substituted. No future games or target-game compositions are used.
- **Role evidence limitation:** Of `1,420` player-game rows (`53` series, `142` games), `568` roles come from box-score signals (jungle and support), `452` are champion-inferred (top/mid/bot), and **`400` (`28.2%`) are unknown** because GRID's end-state feed lacks explicit Riot lane labels.
- **Two protocols over all `44` Game 3–5 decisions (`28` series reaching Game 3+):**
  - **Pre-series planning:** Uses strictly earlier series (`endDate(T) < startDate(S)`) only.
  - **Between-game coaching:** Additionally includes completed earlier games (`1..g-1`) of the current series (never Game `g` or later).
- **Baselines:** Evaluated on identical decisions against no-intervention, availability count, independent role-depth, greedy substitution, frequency substitution, exact matching without adversarial search, and full adversarial search with matched repairs.
- **Uncertainty:** Whole-series paired bootstrap (`800` samples, seed `20261229`) across `26` covered series.

## Results (Between-Game Coaching)

| Measure | Count / Rate |
|---|---:|
| Eligible series reaching Game 3+ | 28 |
| Eligible Game 3 / 4 / 5 decisions | 28 / 10 / 6 (44 total) |
| Evaluated decisions (coverage) | 42 / 44 (95.5%) |
| Abstained decisions | 2 (`1` incomplete opponent pool, `1` no legal plan) |
| Decisions already infeasible under observed locked-game pools | 39 / 42 |
| Valid opponent disruptions tested | 232 (`0` opponent-infeasible excluded) |
| Flagged vulnerable / broken by observed Game `g` | 42 / 37 (37 TP, 5 FP) |
| Minimal repairs generated | 3 |
| Repairs surviving the exact same observed intervention | 1 / 3 |
| Repairs with remaining vulnerabilities | 3 / 3 |
| Runtime | 5.8 s |

### Baseline comparison (`n = 42` common decisions, `26` series)

| Strategy | Flagged vulnerable | Survived observed Game `g` |
|---|---:|---:|
| No intervention | 0/42 | 5/42 (11.9%) |
| Availability count only (`>=5`) | 0/42 | 0/42 (0.0%) |
| Independent role-depth | 2/42 | 0/42 (0.0%) |
| Greedy first-available substitution | 0/42 | 8/42 (19.0%) |
| Frequency-based substitution | 0/42 | 16/42 (38.1%) |
| Exact matching (no adversarial search) | 39/42 (34 TP, 5 FP) | 0/42 |
| Full adversarial + matched repairs | 42/42 (37 TP, 5 FP) | 6/42 (14.3%) |

**Paired whole-series bootstrap 95% intervals (survival difference):**

- Full adversarial vs no intervention: **`0.0%` to `+8.1%`**
- Full adversarial vs greedy substitution: **`-13.6%` to `+4.4%`**

In **Pre-Series Planning**, `40/44` decisions had complete prior five-role pools (`4` abstained: `1` incomplete C9 pool, `3` incomplete opponent pool), and all `40/40` pre-series plans collided with earlier spent champions in Games `1..g-1` before Game `g` began.

## Aggregate case study (non-identifying)

Across the `42` evaluated between-game decisions, the strongest case meeting all predeclared criteria (flagged before observation, broken by the observed Game `g` intervention, repair survives the exact same intervention, fewest edits) was a **2026 Game 3 matchup against LYON** built strictly from `41` prior Cloud9 series and `8` prior opponent series:

- `83` valid opponent disruptions tested (`0` opponent-infeasible excluded).
- `9` breaking disruptions found (smallest witness: a `ban` targeting `support`).
- The observed Game 3 opponent intervention broke the candidate plan.
- The engine generated a **1-selection repair** that survived the exact same observed Game 3 intervention.
- **Remaining risk:** `8` other valid disruptions remained after that repair.

No series ID, exact date, player name, or full draft sequence is published.

## Honest conclusion

**This evaluation does not establish a statistically reliable survival advantage for adversarial search over simple frequency substitution (`14.3%` vs `38.1%`), and both paired bootstrap intervals include zero.** The primary bottleneck is data coverage: `28.2%` of player-game rows have `unknown` roles, causing `39/42` locked-game checks to fail on unseen earlier-game champions rather than genuine Fearless exhaustion. The result demonstrates technical feasibility (including one legitimate 2026 Game 3 repair case) and clearly motivates coach-configured or explicit Riot lane-label role pools before drawing broader predictive conclusions.
