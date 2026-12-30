# League-wide historical validation study — preregistered protocol & results

**Branch:** `study/league-wide-validation` (branched from frozen production commit `caea389`)  
**Production app status:** Frozen at `caea389`; no frontend, demo, solver, or Vercel changes were made.  
**Data protection:** Raw authorized local GRID caches remain strictly local (gitignored, never committed or sent to external services). Only publication-safe aggregate metrics (with `n >= 5` thresholds where applicable and zero match IDs, exact match dates, or player identifiers) appear in this document.

## 1. Corpus audit (verified directly on disk)

| Corpus | Games | Series | Series reaching G3+ | Teams | Patches | Complete 20-action drafts | Role coverage | Date range (year) |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| Authorized local league corpus (`league-games.json`) | `1,695` | `727` | `307` (`413` late games; `826` team-game slots) | `53` | `28` | `1,682` (`99.2%`) | Jungle: **`100.0%`** (`3,390/3,390` `neutral-minion-gap`); other 4 lanes: **unavailable** | `2025`–`2026` |
| Authorized local Cloud9 player-game corpus (`c9-player-games.json`) | `142` | `53` | `28` (`44` C9 G3–5 slots) | `1` focus + opponents | — | — | Box-score (JGL+SUP): `568/1,420` (`40.0%`); champion-inferred (TOP/MID/BOT): `452/1,420` (`31.8%`); **unknown: `400/1,420` (`28.2%`)** | `2025`–`2026` |

- Invalid calendar dates in `league-games.json`: `0 / 1,695`.
- Multi-date (midnight-crossing UTC) series in `league-games.json`: **`14`**.
- Series format distribution (`league-games.json`): `best-of-3`: `1,028` games; `best-of-5`: `496` games; `best-of-1`: `171` games.
- Series length distribution: `1`: `172`, `2`: `248`, `3`: `231`, `4`: `46`, `5`: `30`.

## 2. Preregistered evaluation protocol (defined before computing results)

### Chronology & leakage prevention
- Every evaluation enforces **strict series-closed chronology**: a training series `T` is eligible for evaluated series `S` **if and only if** `endDate(T) < startDate(S)` using strict UTC calendar date validation (`isValidCalendarDate`).
- Same-day, overlapping, future, and incomplete-date series are strictly excluded.
- No target-game compositions, future series, or hindsight-assisted substitutions are ever used to construct candidate plans or familiarity rankings.

### Hypotheses & primary metrics
- **H1 (Champion depletion):** Under Fearless Draft, the share of a team's picks drawn from its strictly pre-series Top-`K` comfort picks (`K = 3` primary; `K = 1, 5` sensitivity) decreases monotonically from Game 1 through Game 5.
  - Primary test: **within-series paired difference** (`G3 − G1`, `G4 − G1`, `G5 − G1`) restricted to series reaching each game index (controlling for series length and team composition effects), with whole-series paired bootstrap 95% CIs (`2,000` samples, seed `20261230`).
- **H2 (Jungle vulnerability detection):** Using strictly pre-series team jungle pools (`100%` box-score observed role; zero fabricated lanes), entering a late game (`G3–G5`) with `<= 2` unspent pre-series jungle champions predicts a **jungle-pool crisis** (opponent bans or picks a champion from that team's live pre-series jungle pool, OR the team is forced onto a champion **outside** its pre-series jungle pool).
  - Baselines: (1) Always abstain/none, (2) Total unspent team pool depth (`<= median` or bottom quartile), (3) League-wide historical jungle ban frequency.
  - Metrics: precision, recall, F1, coverage, false-positive rate, and abstention count.
- **H3 (Fixed-opponent retrospective counterfactual repair):** When a team enters Game `g ∈ {3, 4, 5}` facing an observed jungle-pool break, testing whether **automatically swapping** Game 1's jungle pick (using strictly pre-series history) to a different legal pre-series jungle pick reduces breaks against the **same observed Game `g` opponent actions**.
  - Explicitly labeled as **fixed-opponent retrospective simulation**: distinguishes genuine survival from invalidated opponent actions, and never claims the opponent would behave identically or that the team would have won.
- **H4 (Player vs. team comfort intelligence):** In `c9-player-games.json` (where individual `playerId` records exist), compare strictly pre-series player-level vs. team-level Top-3 comfort-pick share across Games 1 → 5, explicitly reporting box-score vs. champion-inferred vs. unknown role coverage.

### Statistical controls & exclusions
- Whole-series paired bootstrap 95% CIs (`2,000` resamples, deterministic seed `20261230`).
- Minimum prior history eligibility for H1–H3: team must have **`>= 5` prior completed series** (`endDate(T) < startDate(S)`); sensitivity check at **`>= 10` prior series**.
- Bonferroni correction note across the 3 primary paired depletion comparisons (`G3 − G1`, `G4 − G1`, `G5 − G1`): significance threshold `α = 0.05 / 3 ≈ 0.0167`.
- **Previous `3/44` feasibility collapse explained (preserved verbatim):** the prior C9 `stress-utility-eval.ts` (`v3`) required complete 5-role pools for both teams and locked Games `1..g-1`; because `28.2%` of player-game rows lack explicit Riot lane labels, `39/44` (`88.6%`) locked-game checks failed before disruption testing began. That `0/3` retrospective full-set repair result is preserved here unchanged.

## 3. Results (corrected `v2` — cluster bootstrap, Fearless-legal swaps, online Q25)

> All values below are strictly series-closed (`endDate(T) < startDate(S)`), aggregate-only, and reproducible from authorized local caches. Raw records are gitignored and never published.
>
> **Corrections applied after independent review (retracting `v1` defects):**
> 1. **True whole-series cluster bootstrap:** both teams in the same series are now resampled together by `seriesKey`, with explicit **Bonferroni-adjusted `98.33%` CIs** (`α = 0.05 / 3`) reported alongside `95%` CIs.
> 2. **Fearless legality in Evaluation C:** counterfactual Game 1 swaps now exclude **all** intervening-game picks (`1..g-1`). Under this correction, genuine expansions dropped from `15/168` → **`0/168`**.
> 3. **Retracted `88.7%` pool-expansion claim:** a 1-for-1 swap between two pre-series junglers keeps live pool size equal (`149/168` unchanged 1-for-1 swaps, **`0/168` strict increases**).
> 4. **Strictly online Q25 baseline:** threshold is computed from completed prior series only (`n >= 20` prior observations), eliminating look-ahead.
> 5. **Scope clarity:** Evaluation B targets **`offPoolSelection`** (separately reporting `opponentTargetedLivePoolRate`), and Evaluation C is a standalone **single-role jungle heuristic** (not the 5-role production counterfactual solver).

### Judge-facing summary table

| Evaluation | Sample & coverage | Primary measured result | Hypothesis verdict | Key limitation |
|---|---|---|---|---|
| **A. Team champion depletion (H1)** | `636` series, `1,217` team-series (`237` abstained `< 5` prior) | Pre-series Top-3 share drops **`9.48%` (G1) → `2.41%` (G5)** (`−74.6%` relative); cluster-paired **G5 − G1: `−10.34 pp` (`95% [−13.79, −7.12]`, `Bonf 98.33% [−14.74, −6.55]`)** | **Strongly supported** (all 95% and Bonferroni CIs exclude 0) | Team-level pick share, not player-specific |
| **B. Jungle off-pool detection (H2)** | `738/826` late team-games (`89.4%` cov; `100%` box-score role) | **`22.9%` (`169/738`)** off-pool picks; `<=2` depth: **`100%` prec (`6/6`), `3.55%` rec**; online prior-Q25 total depth (`n=716`): **`53.7%` prec, `13.8%` rec (`F1=22.0%`, `FPR=3.4%`)** | **Mixed / partially supported** | Low recall for hard `<=2` threshold on wide pools |
| **C. Fixed-opponent single-role jungle heuristic (H3)** | `169` off-pool crises (`168` legal swaps, `1` no alt) | **`0/168` strict pool-size increases** (`149/168` 1-for-1 swaps); **`0/168` expanded unblocked options** under exact observed Game `g`; **`25/168` (`14.9%`)** invalidated an opponent action | **Negative / retracted `v1` claim** (no benefit established) | Standalone single-role heuristic, fixed opponent |
| **D. Player vs team comfort (H4, C9 cache)** | `1,420` rows (`53` series) | Player Top-3 **`38.26%` (G1) → `20.00%` (G5)** vs team **`8.75%` → `3.33%`**; cluster-paired `(player−team)` G3−G1: **`−2.88 pp` `[−15.38, +9.23]`** | **Descriptive signal; differential unresolved** (`CI` includes 0) | `28.2%` unknown lane roles |

### Evaluation A — Champion depletion (`Top-3`, `minPriorSeries = 5`)

| Game | Share of picks in pre-series Top-3 | Picks / total | Unique series |
|---|---:|---:|---:|
| Game 1 | `9.48%` | `577 / 6,085` | `636` |
| Game 2 | `7.64%` | `373 / 4,880` | `501` |
| Game 3 | `5.22%` | `140 / 2,680` | `277` |
| Game 4 | `3.19%` | `23 / 720` | `75` |
| Game 5 | `2.41%` | `7 / 290` | `30` |

**Within-series paired differences vs Game 1 (whole-series cluster bootstrap, `2,000` samples, seed `20261230`):**

- `G3 − G1` (`277` series, `536` pairs): **`−3.84 pp`**, `95% CI [−5.34, −2.33]`, **`Bonferroni 98.33% [−5.74, −2.04]`** (excludes zero)
- `G4 − G1` (`75` series, `144` pairs): **`−7.36 pp`**, `95% CI [−9.86, −4.90]`, **`Bonferroni 98.33% [−10.35, −4.22]`** (excludes zero)
- `G5 − G1` (`30` series, `58` pairs): **`−10.34 pp`**, `95% CI [−13.79, −7.12]`, **`Bonferroni 98.33% [−14.74, −6.55]`** (excludes zero)

**Sensitivity checks (all `G5 − G1` 95% and Bonferroni `98.33%` CIs exclude zero):**

- `Top-1, minPrior = 5`: `−3.79 pp`, `95% [−5.96, −1.67]`, `Bonf [−6.44, −1.02]`
- `Top-5, minPrior = 5`: `−10.00 pp`, `95% [−15.09, −5.17]`, `Bonf [−16.55, −4.14]`
- `Top-3, minPrior = 10`: `−10.61 pp`, `95% [−14.51, −7.06]`, `Bonf [−15.42, −6.25]`

### Evaluation B — Jungle off-pool detection (`100%` box-score observed role)

| Threshold / Baseline | `minPrior` | `n` | TP | FP | FN | TN | Precision | Recall | F1 | FPR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Live jungle pool `<= 2` | `5` | `738` | `6` | `0` | `163` | `569` | `100.0%` | `3.55%` | `6.86%` | `0.00%` |
| Live jungle pool `<= 1` | `5` | `738` | `1` | `0` | `168` | `569` | `100.0%` | `0.59%` | `1.18%` | `0.00%` |
| Online prior-Q25 total depth (no look-ahead) | `5` | `716` | `22` | `19` | `137` | `538` | `53.7%` | `13.8%` | `22.0%` | `3.4%` |
| League top-5 banned jungle overlap | `5` | `738` | `0` | `0` | `169` | `569` | — | `0.00%` | — | `0.00%` |
| Always abstain / none | `5` | `738` | `0` | `0` | `169` | `569` | — | `0.00%` | — | `0.00%` |
| Live jungle pool `<= 2` | `10` | `670` | `2` | `0` | `141` | `527` | `100.0%` | `1.40%` | `2.76%` | `0.00%` |
| Online prior-Q25 total depth (no look-ahead) | `10` | `647` | `10` | `18` | `122` | `497` | `35.7%` | `7.58%` | `12.5%` | `3.5%` |

- Separately observed (not the detector target): `90.51%` (`minPrior = 5`) and `90.90%` (`minPrior = 10`) of late-game team-game slots saw an opponent ban or pick targeting at least one live pre-series jungle champion.

### Evaluation C — Fixed-opponent retrospective single-role jungle heuristic

- Evaluated off-pool jungle crises (`minPrior = 5`): **`169`** (`168` legal swaps; `1` with no legal pre-series alternative).
- Strict live pool-size increases (`liveAfter > liveBefore`): **`0 / 168` (`0.0%`)**.
- Equal-size 1-for-1 swaps (`liveAfter === liveBefore`): **`149 / 168` (`88.7%`)** — retracted the `v1` claim that these expanded pool size.
- Expanded unblocked options under exact observed Game `g` actions: **`0 / 168` (`0.0%`)** (the `v1` `15/168` figure was an artifact of illegally reusing intervening-game picks).
- Invalidated an observed opponent action (separately counted): **`25 / 168` (`14.9%`)**.

### Evaluation D — Player vs. team comfort (`c9-player-games.json`)

| Game | Player Top-3 share (`n`) | Team Top-3 share (`n`) |
|---|---:|---:|
| Game 1 | `38.26%` (`230`) | `8.75%` (`240`) |
| Game 2 | `26.15%` (`195`) | `7.32%` (`205`) |
| Game 3 | `28.80%` (`125`) | `6.15%` (`130`) |
| Game 4 | `20.00%` (`50`) | `8.00%` (`50`) |
| Game 5 | `20.00%` (`30`) | `3.33%` (`30`) |

- Cluster-paired differential `(player − team)` for `G3 − G1` (`26` series, `26` clusters): `−2.88 pp`, `95% CI [−15.38 pp, +9.23 pp]` (includes zero — unresolved).
- Role provenance across `1,420` rows: `568` box-score (`40.0%`), `452` champion-inferred (`31.8%`), **`400` unknown (`28.2%`)**.

## 4. What this means for Fearless Series Desk

1. **The underlying Fearless problem is decisively confirmed** (`H1`): across `636` real pro series, pre-series Top-3 comfort pick share drops **`74.6%` relatively** from Game 1 to Game 5 (`−10.34 pp`, cluster-bootstrap `Bonferroni 98.33% CI [−14.74, −6.55]`, excluding zero across every sensitivity check).
2. **Player comfort pools are far tighter than team pools** (`H4` descriptive): `38.3% → 20.0%` player-level vs `8.8% → 3.3%` team-level.
3. **Why the previous `3/44` 5-role result collapsed:** GRID end-state files lack explicit Riot lane labels (`28.2%` unknown in C9 cache, 4 of 5 lanes absent in `league-games.json`). That `0/3` retrospective result remains preserved unchanged in `docs/HISTORICAL_UTILITY.md`.
4. **Honest negative finding on single-role heuristic swaps (`H3`):** once Fearless legality across intervening games and strict pool-size counting are enforced, the standalone Game 1 jungle swap heuristic achieves **`0/168`** strict pool-size increases and **`0/168`** unblocked expansions against fixed observed Game `g` actions. No historical match-win or repair-effectiveness claim is made.
