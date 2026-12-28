# Historical recommendation backtest

Generated 2026-12-28 from 142 official GRID game records across 53 dated series (2025-01-25 to 2026-10-03). The artifact contains aggregate metrics only; no match-level rows or identifiers are published.

The original chronological split used 31 warm-up series, 10 validation series, and 12 evaluation series. This is the previously published and inspected benchmark, not an untouched test set. Original evaluation period: 2026-06-13–2026-10-03. Prior strength was selected by validation Brier score: 20.

The nested evaluation uses 33 outer series and 99 game decisions. Each outer series has at least 20 prior series; each model is selected on the previous 8 series using Top-3 hit rate, then MRR, then a predefined simplicity order. Deployment model: picks=equal-weight-baseline, bans=time-decayed; selected using 8 recent validation series through 2026-10-03.
The four legacy hierarchical ablations retain the published 20 pseudo-game prior; the new patch/game/population shrinkage candidates use the predeclared 10 pseudo-game strength.

Targets are separate: any opponent pick in a target game and any opponent ban in a target game. They are full-game set membership, not exact next-action predictions; normalized records do not retain complete pick/ban action order. For target-series later games, only earlier completed games are included. Other training series must have an earlier calendar date; different series on the same date are conservatively excluded because exact event times are unavailable.

### Previously inspected benchmark · opponent champion picks

| Model | Decisions | Candidate coverage | Target coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| global | 35 | 100.0% | 100.0% | 100.0% (35/35) | 8.6% (3/35) | 0.0%–18.9% | 31.4% (11/35) | 37.1% (13/35) | 0.264 | 11.4% | 8.6% (3/35) | 4.4% (n=3761) |
| opponent | 35 | 100.0% | 100.0% | 100.0% (35/35) | 14.3% (5/35) | 3.2%–24.3% | 34.3% (12/35) | 51.4% (18/35) | 0.311 | 11.4% | 14.3% (5/35) | 4.9% (n=3761) |
| game | 35 | 100.0% | 100.0% | 97.1% (34/35) | 17.1% (6/35) | 3.6%–32.3% | 31.4% (11/35) | 40.0% (14/35) | 0.302 | 11.4% | 17.6% (6/34) | 6.1% (n=3761) |
| recent | 35 | 100.0% | 100.0% | 100.0% (35/35) | 11.4% (4/35) | 3.2%–18.4% | 37.1% (13/35) | 51.4% (18/35) | 0.299 | 12.4% | 11.4% (4/35) | 4.9% (n=3761) |
| legacy | 35 | 100.0% | 100.0% | 85.7% (30/35) | 2.9% (1/35) | 0.0%–8.1% | 17.1% (6/35) | 37.1% (13/35) | 0.192 | 5.7% | 3.3% (1/30) | 4.7% (n=3761) |
| hierarchical | 35 | 100.0% | 100.0% | 77.1% (27/35) | 5.7% (2/35) | 0.0%–12.8% | 17.1% (6/35) | 28.6% (10/35) | 0.211 | 6.7% | 7.4% (2/27) | 4.4% (n=3761) |

### Previously inspected benchmark · opponent bans

| Model | Decisions | Candidate coverage | Target coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| global | 35 | 100.0% | 100.0% | 100.0% (35/35) | 8.6% (3/35) | 0.0%–15.8% | 42.9% (15/35) | 54.3% (19/35) | 0.303 | 15.2% | 8.6% (3/35) | 4.3% (n=3761) |
| opponent | 35 | 100.0% | 100.0% | 100.0% (35/35) | 17.1% (6/35) | 5.7%–30.3% | 65.7% (23/35) | 85.7% (30/35) | 0.446 | 25.7% | 17.1% (6/35) | 4.4% (n=3761) |
| game | 35 | 100.0% | 100.0% | 97.1% (34/35) | 11.4% (4/35) | 0.0%–25.0% | 37.1% (13/35) | 51.4% (18/35) | 0.306 | 14.3% | 11.8% (4/34) | 5.6% (n=3761) |
| recent | 35 | 100.0% | 100.0% | 100.0% (35/35) | 17.1% (6/35) | 5.7%–30.3% | 65.7% (23/35) | 85.7% (30/35) | 0.446 | 25.7% | 17.1% (6/35) | 4.4% (n=3761) |
| legacy | 35 | 100.0% | 100.0% | 97.1% (34/35) | 22.9% (8/35) | 7.7%–43.2% | 48.6% (17/35) | 74.3% (26/35) | 0.424 | 20.0% | 23.5% (8/34) | 4.5% (n=3761) |
| hierarchical | 35 | 100.0% | 100.0% | 77.1% (27/35) | 14.3% (5/35) | 2.9%–28.1% | 48.6% (17/35) | 71.4% (25/35) | 0.354 | 18.1% | 14.8% (4/27) | 4.2% (n=3761) |

### Nested rolling-origin ablation · opponent champion picks

| Model | Decisions | Candidate coverage | Target coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Published hierarchical ranking | 99 | 96.0% | 96.0% | 96.0% (95/99) | 9.1% (9/99) | 4.1%–15.4% | 27.3% (27/99) | 40.4% (40/99) | 0.249 | 11.4% | 9.5% (9/95) | not available (n=0) |
| Hierarchical posterior mean | 99 | 96.0% | 96.0% | 96.0% (95/99) | 16.2% (16/99) | 10.6%–22.5% | 40.4% (40/99) | 56.6% (56/99) | 0.333 | 14.8% | 18.9% (18/95) | not available (n=0) |
| Hierarchical without disposition ordering | 99 | 96.0% | 96.0% | 96.0% (95/99) | 8.1% (8/99) | 3.1%–13.9% | 17.2% (17/99) | 21.2% (21/99) | 0.151 | 6.7% | 8.4% (8/95) | not available (n=0) |
| Hierarchical without interval ordering | 99 | 96.0% | 96.0% | 96.0% (95/99) | 12.1% (12/99) | 7.0%–18.4% | 32.3% (32/99) | 45.5% (45/99) | 0.285 | 12.8% | 12.6% (12/95) | not available (n=0) |
| Opponent raw frequency | 99 | 97.0% | 97.0% | 97.0% (96/99) | 10.1% (10/99) | 5.2%–15.0% | 25.3% (25/99) | 40.4% (40/99) | 0.255 | 10.1% | 10.4% (10/96) | 4.9% (n=9522) |
| Opponent frequency, not Fearless-spent entering | 99 | 97.0% | 97.0% | 97.0% (96/99) | 13.1% (13/99) | 8.0%–17.8% | 31.3% (31/99) | 49.5% (49/99) | 0.292 | 11.1% | 13.5% (13/96) | not available (n=0) |
| Opponent frequency smoothed to C9 population | 99 | 97.0% | 97.0% | 97.0% (96/99) | 16.2% (16/99) | 9.7%–23.7% | 38.4% (38/99) | 50.5% (50/99) | 0.319 | 13.8% | 16.7% (16/96) | 4.6% (n=9522) |
| Recent opponent frequency · last 10 series | 99 | 97.0% | 97.0% | 97.0% (96/99) | 10.1% (10/99) | 5.2%–15.0% | 26.3% (26/99) | 40.4% (40/99) | 0.257 | 10.4% | 10.4% (10/96) | 4.9% (n=9522) |
| Opponent frequency · 10-series half-life | 99 | 97.0% | 97.0% | 97.0% (96/99) | 10.1% (10/99) | 5.3%–15.3% | 32.3% (32/99) | 45.5% (45/99) | 0.271 | 11.8% | 10.4% (10/96) | 4.9% (n=9522) |
| Game-index frequency shrunk to other games | 99 | 97.0% | 97.0% | 97.0% (96/99) | 12.1% (12/99) | 7.4%–16.8% | 32.3% (32/99) | 45.5% (45/99) | 0.286 | 11.4% | 12.5% (12/96) | 4.9% (n=9522) |
| Patch frequency shrunk to other patches | 99 | 97.0% | 97.0% | 97.0% (96/99) | 12.1% (12/99) | 6.8%–16.8% | 28.3% (28/99) | 40.4% (40/99) | 0.273 | 11.1% | 12.5% (12/96) | 5.0% (n=9522) |
| Equal blend of opponent, game and patch estimates | 99 | 97.0% | 97.0% | 97.0% (96/99) | 16.2% (16/99) | 10.4%–22.7% | 36.4% (36/99) | 51.5% (51/99) | 0.315 | 13.1% | 16.7% (16/96) | 4.7% (n=9522) |
| Equal blend of opponent, recent and population rates | 99 | 97.0% | 97.0% | 97.0% (96/99) | 15.2% (15/99) | 9.6%–21.4% | 39.4% (39/99) | 53.5% (53/99) | 0.324 | 14.1% | 15.6% (15/96) | not available (n=0) |

### Nested rolling-origin ablation · opponent bans

| Model | Decisions | Candidate coverage | Target coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Published hierarchical ranking | 99 | 100.0% | 100.0% | 100.0% (99/99) | 19.2% (19/99) | 10.5%–26.9% | 54.5% (54/99) | 71.7% (71/99) | 0.398 | 23.2% | 19.2% (19/99) | not available (n=0) |
| Hierarchical posterior mean | 99 | 100.0% | 100.0% | 100.0% (99/99) | 24.2% (24/99) | 13.0%–36.4% | 57.6% (57/99) | 78.8% (78/99) | 0.448 | 22.9% | 28.3% (28/99) | not available (n=0) |
| Hierarchical without disposition ordering | 99 | 100.0% | 100.0% | 100.0% (99/99) | 14.1% (14/99) | 7.8%–20.4% | 26.3% (26/99) | 29.3% (29/99) | 0.217 | 9.8% | 15.2% (15/99) | not available (n=0) |
| Hierarchical without interval ordering | 99 | 100.0% | 100.0% | 100.0% (99/99) | 16.2% (16/99) | 8.4%–23.5% | 42.4% (42/99) | 69.7% (69/99) | 0.371 | 17.8% | 16.2% (16/99) | not available (n=0) |
| Opponent raw frequency | 99 | 99.0% | 99.0% | 99.0% (98/99) | 23.2% (23/99) | 12.5%–34.6% | 56.6% (56/99) | 71.7% (71/99) | 0.437 | 23.2% | 23.5% (23/98) | 4.9% (n=9710) |
| Opponent frequency, not Fearless-spent entering | 99 | 99.0% | 99.0% | 99.0% (98/99) | 20.2% (20/99) | 10.5%–31.8% | 55.6% (55/99) | 73.7% (73/99) | 0.421 | 23.9% | 20.4% (20/98) | not available (n=0) |
| Opponent frequency smoothed to C9 population | 99 | 99.0% | 99.0% | 99.0% (98/99) | 24.2% (24/99) | 12.9%–37.9% | 61.6% (61/99) | 74.7% (74/99) | 0.449 | 24.2% | 24.5% (24/98) | 4.5% (n=9710) |
| Recent opponent frequency · last 10 series | 99 | 99.0% | 99.0% | 99.0% (98/99) | 23.2% (23/99) | 12.5%–34.6% | 56.6% (56/99) | 71.7% (71/99) | 0.437 | 23.2% | 23.5% (23/98) | 4.9% (n=9710) |
| Opponent frequency · 10-series half-life | 99 | 99.0% | 99.0% | 99.0% (98/99) | 28.3% (28/99) | 15.7%–40.8% | 62.6% (62/99) | 75.8% (75/99) | 0.485 | 26.9% | 28.6% (28/98) | 4.8% (n=9710) |
| Game-index frequency shrunk to other games | 99 | 99.0% | 99.0% | 99.0% (98/99) | 24.2% (24/99) | 12.9%–35.6% | 57.6% (57/99) | 73.7% (73/99) | 0.446 | 23.2% | 24.5% (24/98) | 4.9% (n=9710) |
| Patch frequency shrunk to other patches | 99 | 99.0% | 99.0% | 99.0% (98/99) | 25.3% (25/99) | 14.7%–36.6% | 58.6% (58/99) | 69.7% (69/99) | 0.453 | 24.6% | 26.5% (26/98) | 4.9% (n=9710) |
| Equal blend of opponent, game and patch estimates | 99 | 99.0% | 99.0% | 99.0% (98/99) | 23.2% (23/99) | 10.5%–35.8% | 57.6% (57/99) | 71.7% (71/99) | 0.443 | 23.2% | 23.5% (23/98) | 4.6% (n=9710) |
| Equal blend of opponent, recent and population rates | 99 | 99.0% | 99.0% | 99.0% (98/99) | 22.2% (22/99) | 9.7%–35.0% | 57.6% (57/99) | 73.7% (73/99) | 0.432 | 23.6% | 22.4% (22/98) | not available (n=0) |

## Nested selection versus inner-selected simple baseline

Positive paired differences favor the nested model-selection procedure. Intervals resample outer series, preserving game-level dependence within a series.

### Picks
- Top-1: difference 1.0 pp, series-bootstrap 95% interval -4.1%–5.4% (99 decisions / 33 series).
- Top-3: difference -1.0 pp, series-bootstrap 95% interval -8.1%–6.5% (99 decisions / 33 series).
- MRR: difference 0.9 pp, series-bootstrap 95% interval -3.8%–5.2% (99 decisions / 33 series).
- Brier: difference -0.0 pp, series-bootstrap 95% interval -0.0%–0.0% (43 decisions / 13 series).

### Bans
- Top-1: difference 1.0 pp, series-bootstrap 95% interval 0.0%–3.4% (99 decisions / 33 series).
- Top-3: difference -3.0 pp, series-bootstrap 95% interval -8.1%–0.0% (99 decisions / 33 series).
- MRR: difference -0.4 pp, series-bootstrap 95% interval -1.4%–0.1% (99 decisions / 33 series).
- Brier: difference -0.0 pp, series-bootstrap 95% interval -0.0%–0.0% (83 decisions / 28 series).

## Interpretation and limitations

- The fixed ablation models are ranked on identical legal candidates; their predictions are full-game champion-set membership, not exact next actions. The selected model can vary by target and outer series.
- After the first exploratory nested run, the simple-model comparison family was broadened to include the already-tested smoothed and time-decayed frequency models. The final nested comparison therefore reflects development feedback and is not an independent confirmation of that family definition.
- The primary selection objective is Top-3 hit rate, with MRR and a predefined simplicity order as tie-breakers. All decision points are scored; the reported shortlist hit rates are not inflated by abstaining on difficult decisions.
- Brier scores are included only where score and target share an unconditional game-level event definition. Availability-conditional rates are not scored as unconditional probabilities. No estimate is claimed to be calibrated without further validation.
- The prior benchmark has been inspected during earlier development. Nested rolling-origin results use chronological inner selection, but repeated model development on this same 53-series dataset means they are not a genuinely unseen future test; a prospective evaluation is still needed.
- This covers C9-versus-opponent history, not opponents' full league-wide histories. Player and role mappings are unavailable. Game-level rows within a series are dependent, so independent sample size is at most the number of outer series.
- Raw full-game frequency is unconditional event set membership and naturally includes events absent because of Fearless restrictions or bans. The pre-draft-available denominator is a separate conditional behavior rate; it is not an unconditional probability or a prediction of which champions survive bans.
- The 10-series decay half-life, 10 pseudo-games for partial pooling, and fixed equal-weight blends are predeclared experimental candidates rather than fitted claims of optimality. Results should be read as exploratory comparisons, not evidence that added complexity improves coaching outcomes.
- 0 series without a parseable calendar date were excluded from the legacy benchmark and rolling-origin windows.
