# Historical recommendation backtest

Generated 2026-12-27 from 142 official GRID game records across 53 dated series (2025-01-25 to 2026-10-03). The artifact contains aggregate metrics only; no match-level rows or identifiers are published.

The chronological split used 31 warm-up series, 10 validation series, and 12 untouched test series. Test period: 2026-06-13–2026-10-03. Prior strength selected on validation: 20. Validation Brier scores by prior strength: {"2":0.04958957674161031,"5":0.04666995739071847,"10":0.04537270635394253,"20":0.044632484435393215}.

Targets are separate: any opponent pick in the target game, and any opponent ban in the target game. They are not next-action predictions because the normalized historical records do not retain full pick/ban order. Prior games from the target series are available only for later-game predictions; all other training series must have an earlier calendar date. Different series on the same calendar date are excluded from one another because event timestamps are unavailable.

### Opponent champion picks

| Model | Decisions | Candidate coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| global | 35 | 100.0% | 100.0% (35/35) | 8.6% (3/35) | 0.0%–18.9% | 31.4% (11/35) | 37.1% (13/35) | 0.264 | 11.4% | 8.6% (3/35) | 4.4% (n=3761) |
| opponent | 35 | 100.0% | 100.0% (35/35) | 14.3% (5/35) | 3.2%–24.3% | 34.3% (12/35) | 51.4% (18/35) | 0.311 | 11.4% | 14.3% (5/35) | 4.9% (n=3761) |
| game | 35 | 100.0% | 97.1% (34/35) | 17.1% (6/35) | 3.6%–32.3% | 31.4% (11/35) | 40.0% (14/35) | 0.302 | 11.4% | 17.6% (6/34) | 6.1% (n=3761) |
| recent | 35 | 100.0% | 100.0% (35/35) | 11.4% (4/35) | 3.2%–18.4% | 37.1% (13/35) | 51.4% (18/35) | 0.299 | 12.4% | 11.4% (4/35) | 4.9% (n=3761) |
| legacy | 35 | 100.0% | 85.7% (30/35) | 2.9% (1/35) | 0.0%–8.1% | 17.1% (6/35) | 37.1% (13/35) | 0.192 | 5.7% | 3.3% (1/30) | 4.7% (n=3761) |
| hierarchical | 35 | 100.0% | 77.1% (27/35) | 5.7% (2/35) | 0.0%–12.8% | 17.1% (6/35) | 28.6% (10/35) | 0.211 | 6.7% | 7.4% (2/27) | 4.4% (n=3761) |

### Opponent bans

| Model | Decisions | Candidate coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| global | 35 | 100.0% | 100.0% (35/35) | 8.6% (3/35) | 0.0%–15.8% | 42.9% (15/35) | 54.3% (19/35) | 0.303 | 15.2% | 8.6% (3/35) | 4.3% (n=3761) |
| opponent | 35 | 100.0% | 100.0% (35/35) | 17.1% (6/35) | 5.7%–30.3% | 65.7% (23/35) | 85.7% (30/35) | 0.446 | 25.7% | 17.1% (6/35) | 4.4% (n=3761) |
| game | 35 | 100.0% | 97.1% (34/35) | 11.4% (4/35) | 0.0%–25.0% | 37.1% (13/35) | 51.4% (18/35) | 0.306 | 14.3% | 11.8% (4/34) | 5.6% (n=3761) |
| recent | 35 | 100.0% | 100.0% (35/35) | 17.1% (6/35) | 5.7%–30.3% | 65.7% (23/35) | 85.7% (30/35) | 0.446 | 25.7% | 17.1% (6/35) | 4.4% (n=3761) |
| legacy | 35 | 100.0% | 97.1% (34/35) | 22.9% (8/35) | 7.7%–43.2% | 48.6% (17/35) | 74.3% (26/35) | 0.424 | 20.0% | 23.5% (8/34) | 4.5% (n=3761) |
| hierarchical | 35 | 100.0% | 77.1% (27/35) | 14.3% (5/35) | 2.9%–28.1% | 48.6% (17/35) | 71.4% (25/35) | 0.354 | 18.1% | 14.8% (4/27) | 4.2% (n=3761) |

## Interpretation and limitations

- Top-K hit rates and ranking metrics measure historical decision-set overlap, not coaching value or optimality. Bans and picks are not combined into one score.
- The hierarchical model is compared with global frequency, opponent frequency, game-index frequency, a recent ten-series frequency, and a legacy count-threshold/raw-rate heuristic. All models receive the same legal candidates and information available at the prediction point.
- Brier scores and calibration bins are descriptive only. The test period is small, and a per-candidate binary target has correlated observations within series; the top-1 interval resamples whole series with a fixed seed.
- The dataset is C9-vs-opponent history, not every opponent's league-wide matches. No player or role identities are included in this evaluation.
- Estimated rates are not calibrated forecasts. Win-impact comparisons are observational and cannot establish the causal value of a ban.
- 0 series without a parseable calendar date were excluded from chronological splitting.
