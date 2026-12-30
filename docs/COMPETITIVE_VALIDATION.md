# Competitive validation report — Fearless Series Desk

**Status:** Merged to `main` (from `study/league-wide-validation` and `competitive-engineering-pass`).
**Scope:** Independent, leakage-free benchmarks against real authorized GRID corpora. Raw data remains strictly local (gitignored).

## 1. Phase-one opponent ban prediction (`2025` train → `2026` held-out)

Implemented in [`src/lib/analytics/phase1-ban-eval.ts`](../src/lib/analytics/phase1-ban-eval.ts), reproduced by [`scripts/run-phase1-ban-eval.ts`](../scripts/run-phase1-ban-eval.ts), verified by [`src/lib/analytics/phase1-ban-eval.test.ts`](../src/lib/analytics/phase1-ban-eval.test.ts).

- **Verified phase-one ordering:** `1,682 / 1,695` (`99.2%`) games contain exact `actions[0..5]` ban ordering (`3` phase-one bans per side).
- **Training split (`2025`):** `1,241` games, `524` series.
- **Held-out evaluation split (`2026`):** `441` games, `201` series, **`882` team-games**, **`2,646` phase-one bans**.
- **Chronology:** strictly series-closed (`endDate(T) < startDate(S)`), zero future-game or target-game leakage; candidate universe = previously observed champions minus Fearless-spent picks.

| Model | Top-1 | Top-3 | Top-5 (95% cluster CI) | MRR | Brier |
|---|---:|---:|---:|---:|---:|
| Historical opponent ban frequency | `9.64%` | `21.84%` | `31.82%` `[30.10%, 33.56%]` | `0.469` | `0.0187` |
| Recent 30-day meta | `12.09%` | `31.37%` | `45.80%` `[43.75%, 47.89%]` | `0.560` | `0.0173` |
| Recency-weighted opponent (`30d` half-life) | `12.93%` | `33.37%` | `48.94%` `[46.83%, 51.05%]` | `0.586` | `0.0179` |
| Same-series opponent ban sheet (corrected unclamped) | `13.79%` | `39.68%` | `51.13%` `[49.13%, 53.07%]` | `0.609` | `0.0283` |
| Regularized logistic regression (`2025` only) | `14.85%` | `40.93%` | `54.31%` `[52.36%, 56.14%]` | `0.638` | `0.0184` |
| **Chronological ensemble** | **`15.23%`** | **`41.65%`** | **`55.59%` `[53.62%, 57.53%]`** | **`0.645`** | **`0.0165`** |

> **Correction note (`9074f62` → fixed):** the initial `sameSeriesBanSheet` clamped ranking scores to `0.99`, collapsing phase-one and phase-two ties alphabetically (`47.66%` / `+7.94 pp`). Ranking now uses unclamped scores separate from Brier probabilities; true baseline is **`51.13%`** and true paired lift is **`+4.46 pp`**.

**Paired improvements (`chronologicalEnsemble` minus baseline, whole-series cluster bootstrap `95%` CI, `2,000` samples):**
- vs `sameSeriesBanSheet` (corrected): **`+4.46 pp` `[+3.22 pp, +5.64 pp]`** (excludes zero)
- vs `recentMeta30d`: **`+9.79 pp` `[+7.85 pp, +11.76 pp]`** (excludes zero)
- vs `historicalOppBanFreq`: **`+23.77 pp` `[+21.63 pp, +25.82 pp]`** (excludes zero)

**Games 2–5 combined (`n = 480` team-games, `135` series with same-series history):**
- `sameSeriesBanSheet` (corrected): **`57.22%`**
- **`chronologicalEnsemble`**: **`63.54%`** (**`+6.32 pp`**, cluster bootstrap 95% CI **`[+4.89 pp, +7.89 pp]`**, excludes zero)

**By game number (ensemble Top-5 coverage):**
- `G1` (`n = 402`, cold-start no same-series sheet): `46.10%`
- `G2` (`n = 268`): **`65.42%`**
- `G3` (`n = 162`): **`61.52%`**
- `G4` (`n = 36`): **`58.33%`**
- `G5` (`n = 14`): **`64.29%`**

### The browser does not run the offline ensemble

The 63.54% figure belongs to the offline ensemble only. It uses rolling meta windows, target-team history and phase-one labels that the public app does not have.

An audit ran the earlier browser approximation of that ensemble on the same 480 held-out team-games with public-like inputs. It covered **52.50%** of phase-one bans, **below** the 57.22% ban-sheet baseline. It was removed.

The app now shows a ban watchlist: opponent bans the coach records for earlier games of the series first, then published ban counts. The ordering was chosen on 2025 games 2–5 (50.05%, against 49.77% for a recency-first ordering). Reproduce with `npx vite-node --config vitest.config.ts scripts/evaluate-ban-watchlist.ts`.

| Games 2–5, proxy inputs | 2025 (design) | 2026 (check) |
|---|---:|---:|
| Published-style history only | 29.20% | 23.47% |
| With observed same-series bans | 50.05% | 53.68% |

These are proxy inputs: opponent history over all earlier league games, while the app publishes only Cloud9-versus-opponent counts. **No accuracy is claimed for the on-screen watchlist.** It is still below the offline ban sheet (57.22%), and without recorded opponent bans it is history only, which is weak. 2026 had already been inspected during earlier work, so treat its column as a check, not a fresh holdout.

## 2. Honest comparison with competitor-reported benchmarks

| Metric | Fearless Forecast (competitor-reported) | Fearless Series Desk (this study, Games 2–5 / Overall) | Comparable? |
|---|---|---|---|
| Evaluation population | `494` LCS/LEC team-games (`139` series, `1,482` bans) | **`480` G2–5 / `882` all-league team-games (`201` series, `2,646` bans)** | **No — different leagues** |
| Ban-sheet baseline Top-5 | `57.0%` | **`57.22%` (G2–5)** / `51.13%` (overall) | Similar target, different population |
| Top-5 ban coverage | `65.2%` | **`63.54%` (G2–5)** / `55.59%` (overall) | No — different leagues |
| Lift over same-series ban-sheet baseline | **`+8.2 pp`** (`[+6.3, +10.0]`) | **`+6.32 pp` (G2–5 `[+4.89, +7.89]`)** / **`+4.46 pp` (overall `[+3.22, +5.64]`)** | Similar target, different population |
| Deterministic 10-player joint verification + brute-force verifier | Not reported | **Yes** (`stress-reference.test-helper.ts`) | Our primary engineering differentiation |
| Automatic earlier-game counterfactual search (Web Worker) | Not reported | **Yes** (`discoverEarlierGameCounterfactuals`) | Our primary coaching differentiation |

We do **not** claim superiority over Fearless Forecast's `65.2%` across non-identical populations.

## 3. Summary of all other verified evidence

1. **League-wide champion depletion (`docs/LEAGUE_WIDE_VALIDATION.md`, `v2`):** across `636` series (`1,217` team-series), pre-series Top-3 share drops **`9.48%` (G1) → `2.41%` (G5)** (`−74.6%` relative); cluster-paired **`G5 − G1: −10.34 pp`** (`95% [−13.79, −7.12]`, `Bonferroni 98.33% [−14.74, −6.55]`). All sensitivity checks exclude zero.
2. **Retrospective repair limitations (preserved honestly):**
   - C9 player-game 5-role evaluation (`docs/HISTORICAL_UTILITY.md`): `3/44` initially feasible (`28.2%` unknown lane roles), `0/3` full-set repair survival.
   - League-wide standalone G1 jungle swap heuristic (`docs/LEAGUE_WIDE_VALIDATION.md`, `v2`): `0/168` strict pool-size increases (`149/168` 1-for-1 swaps), `0/168` unblocked expansions against fixed observed Game `g` actions, `25/168` invalidated opponent actions.
3. **Pareto-efficient alternative selection:** implemented and tested in [`src/lib/strategy/pareto.ts`](../src/lib/strategy/pareto.ts).
4. **JetBrains Strategy Inspector CLI + WebStorm run configuration:** [`scripts/strategy-inspect.ts`](../scripts/strategy-inspect.ts) and [`.idea/runConfigurations/strategy-inspect.xml`](../.idea/runConfigurations/strategy-inspect.xml) reuse the exact verified production engine (`stressTestPlan`, `discoverEarlierGameCounterfactuals`). Note: this is a **JetBrains-integrated CLI / run configuration**, not a packaged native IntelliJ plugin.
5. **Authentic Junie independent audit:** logged verbatim in [`docs/JETBRAINS_EVIDENCE.md`](JETBRAINS_EVIDENCE.md) (discovered real public snapshot small-count leak fixed in `8f019ea`).

## 4. Known limitations & next steps

- **No Python/LightGBM GBDT reranker yet:** adding a tuned gradient-boosted tree model and explicit LCS/LEC region filtering could directly narrow the gap on the held-out Top-5 ban-prediction target.
- **No explicit Riot lane labels for `top/mid/bot/support` in `league-games.json`:** restricts full 5-role historical replay without fabricating lane assignments.
- **Native IntelliJ plugin not built:** delivered a working WebStorm run-configuration CLI (`strategy-inspect`) reusing the exact TypeScript engine instead of claiming an untested native plugin.
