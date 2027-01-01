# Retrospective historical stress-utility evaluation

Generated 2026-12-29 from the authorized local Cloud9 player-game corpus (`.local-cache/c9-player-games.json`, gitignored). No raw match rows, player names, exact match dates, or series IDs are published here.

## Corrections from independent audit (`v2` → `v3`)

An independent review of `v2` identified three critical defects in `src/lib/analytics/stress-utility-eval.ts`. All three are fixed in **`retrospective-stress-utility-v3-full-set-feasible-only`** with regression tests in `src/lib/analytics/stress-utility-eval.test.ts`:

1. **Order-dependent single-hit repair check (retracted `1/3` LYON claim):** `v2` picked only the *first* matching opponent ban/pick (`.find(...)`) when checking whether a repair survived. Reversing the same ban array flipped survival outcomes. `v3` evaluates every original and repaired plan against the **complete, order-independent observed Game `g` intervention set** (all opponent bans and picks simultaneously). Under full-set checking, **`0/3` repairs survived** (retracting the earlier `1/3` claim).
2. **Unfair hindsight baselines & unmeasured counters (retracted `38.1%` vs `14.3%`):** `v2` allowed greedy/frequency substitution to see Game `g`'s opponent bans and picks before substituting, while three baselines never incremented `survivedObservedAfterAction`. `v3` evaluates all 7 baselines strictly **pre-observation** with consistent survival accounting, and isolates post-observation hindsight substitutions in `oracleUpperBounds`.
3. **Already-infeasible starting plans counted as breaks:** `v2` lumped `39` already-infeasible locked-game decisions into `42` evaluated decisions. `v3` excludes them into `abstentions.initialPlanInfeasible`, leaving only the **`3/44` (`6.8%`) initially feasible decisions** in the true disruption cohort.

## Methodology (`retrospective-stress-utility-v3-full-set-feasible-only`)

- **Role pools:** Built strictly from prior completed series (`endDate(T) < startDate(S)`). No illustrative pools are substituted. No future games or target-game compositions are used.
- **Role evidence limitation:** Of `1,420` player-game rows (`53` series, `142` games), `568` roles come from box-score signals (jungle and support), `452` are champion-inferred (top/mid/bot), and **`400` (`28.2%`) are unknown** because GRID's end-state feed lacks explicit Riot lane labels.
- **Two protocols over all `44` Game 3–5 decisions (`28` series reaching Game 3+):**
  - **Pre-series planning:** Uses strictly earlier series (`endDate(T) < startDate(S)`) only.
  - **Between-game coaching:** Additionally includes completed earlier games (`1..g-1`) of the current series (never Game `g` or later).
- **Initial feasibility gate:** Decisions whose starting plan fails under observed locked-game pools or spent champions are excluded into `abstentions.initialPlanInfeasible` rather than counted as vulnerabilities or opponent-caused breaks.
- **Full-set observed verification:** Original and repaired plans are checked against **all** observed Game `g` opponent bans and picks simultaneously (C9-side legality and role feasibility, passing `opponent: null` so unseen real opponent picks outside our incomplete prior estimate are not misattributed as breaking C9's plan).

## Results

| Measure | Pre-series planning | Between-game coaching |
|---|---:|---:|
| Eligible series reaching Game 3+ | 28 | 28 |
| Eligible Game 3 / 4 / 5 decisions | 44 (28/10/6) | 44 (28/10/6) |
| Incomplete prior pools / cannot build plan | 4 (`1` C9, `3` opp) | 2 (`1` opp, `1` no plan) |
| Excluded: initially infeasible starting plan | **40** (`36` spent, `4` missing role) | **39** (`0` spent, `39` missing role) |
| **Initially feasible cohort (true coverage)** | **0 / 44 (0.0%)** | **3 / 44 (6.8%)** |
| Valid opponent disruptions tested | 0 | 232 (`0` opponent-infeasible) |
| Flagged vulnerable / broken by full observed set | 0 / 0 | 3 / 3 (3 TP, 0 FP) |
| Minimal repairs generated | 0 | 3 |
| Repairs surviving **full** observed intervention set | 0 | **0 / 3** |
| Repairs with remaining vulnerabilities | 0 | 3 / 3 |
| Runtime | 13 ms | 1.03 s |

### Non-degenerate pre-observation baselines (Between-Game Coaching, `n = 3` initially feasible decisions)

| Pre-observation strategy | Flagged vulnerable | Survived full observed Game `g` |
|---|---:|---:|
| No intervention | 0/3 | 0/3 |
| Full adversarial + matched repairs | 3/3 (3 TP, 0 FP) | 0/3 |

*Excluded 5 degenerate baselines:* `availabilityCountOnly`, `independentRoleDepth`, and `exactMatchNoAdversarial` are identically `false` on an initially feasible cohort (and reuse `noIntervention` survival); reactive pre-observation greedy/frequency substitution is a no-op when the starting plan is already disjoint from `spent`.

### Pre-observation repair-ranking comparison (`n = 3` decisions with candidate repairs)

| Repair-ranking rule (pre-observation) | Survived full observed Game `g` | Total remaining breaks | Avg remaining breaks |
|---|---:|---:|---:|
| Minimum edits | 0/3 | 25 | 8.33 |
| Maximum remaining flexibility | 0/3 | 25 | 8.33 |
| Maximum valid disruption survival | 0/3 | 24 | 8.00 |
| Minimum breaking scenario count | 0/3 | 24 | 8.00 |
| Minimum worst-case uncovered roles | 0/3 | 24 | 8.00 |
| Opponent-weighted resilience (all breaking sets; separate ban/pick counts) | 0/3 | 24 | 8.00 |

*Candidate-set scope:* ranking evaluates the deduplicated union (`stress.candidateRepairs`) across **all** budget-1 breaking scenarios returned by `stressTestPlan`, not only `ranked[0].repairs`. Multi-action (`budget >= 2`) repairs are not yet enumerated.

**Separate post-observation hindsight references (NOT pre-observation baselines):**
- Hindsight greedy heuristic (not an upper bound): `0/3` survived
- Hindsight frequency heuristic (not an upper bound): `1/3` survived
- **Exact hindsight feasibility upper bound** (`analyzeRoleFeasibility` bipartite matching on `pools.c9 \ observedBlocked`): **`3/3` feasible** (directly showing why the two heuristics are not mathematical upper bounds)

**Paired bootstrap 95% CIs:** `null` (insufficient sample size: `n = 3 < 8` series).

## Aggregate case summary (non-identifying)

With only `3/44` initially feasible decisions and `0/3` repairs surviving the complete observed Game `g` intervention set, **no historical case currently satisfies the full repair-survival criterion** (the earlier `v2` single-hit LYON claim is retracted). The strongest evaluated feasible case (a 2026 Game 3 matchup against FlyQuest built from `29` prior C9 series and `6` prior opponent series; no series ID, exact date, or draft sequence published) tested `77` valid disruptions, found `8` breaking disruptions (`ban` targeting `support`), generated a 1-selection repair, and failed to survive the full `10`-action observed Game 3 set (`8` remaining vulnerabilities).

## Honest conclusion

**The corrected `v3` evaluation does not establish historical coaching utility or a statistically reliable survival advantage.** With `28.2%` unknown lane roles in the GRID end-state corpus, only `3/44` (`6.8%`) between-game decisions (and `0/44` pre-series decisions) even start with feasible plans under strictly pre-series observed pools, and `0/3` pre-observation repairs survived the full observed 10-action opponent set. Explicit Riot lane labels or coach-configured pools are required before drawing quantitative historical utility conclusions.

## Re-run, 2027-01-01

`npm run stress:utility` and `scripts/run-league-wide-validation.ts` reproduce the figures above on the local corpus: 3 of 44 between-game decisions initially feasible (0 of 44 pre-series), 0 of 3 repairs surviving the full observed set, and 0 of 168 heuristic swaps enlarging the pool. Coach readiness has no historical counterpart in the feed, so the preparation decision is not evaluated here.
