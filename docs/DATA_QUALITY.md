# Local GRID corpus quality

This report describes an authorized local scan. The raw reconstruction stays in `.local-cache/` and is not committed.

Scan date: 2026-12-29. Source: official GRID starter folder on this machine.

| Measure | Count |
|---|---:|
| Series files scanned | 745 |
| Missing or unreadable files | 0 |
| Valid series | 727 |
| Eligible games with five picks per team | 1,695 |
| Excluded games | 44 |
| Organizations | 53 |
| Unique player identifiers observed | 282 |
| Games with at least 20 mapped draft actions | 1,682 |
| Games with player champion fields | 1,695 |
| Games with first-blood or objective fields | 1,695 |
| Cloud9 games in this scan | 142 |
| Cloud9 series | 53 |
| Cloud9 games mapped by the public snapshot pipeline | 142 |

## Exclusions

- 17 series had no valid League of Legends session in `meta/games.csv`. Those series contained 43 games.
- 1 series was marked invalid in the feed and contained 1 game.
- No eligible game in the valid series was dropped for incomplete picks in this rebuild.

The earlier public sample of 142 games is the Cloud9 slice. It is not evidence that the starter folder contains only 142 games.

A previous independent note cited 1,697 valid games and 728 valid series. This scan's eligibility rule is five mapped picks per team after champion-name normalization, plus the session-valid and series-valid flags above. The two counts are close and are not treated as the same definition.

## Coverage

- Dates: 2025-01-15 to 2026-10-13.
- Patches observed after normalization: 15.1–15.3, 15.6–15.11, 15.14–15.18, 16.1–16.4, 16.6–16.11, 16.14–16.17. Some patch numbers are absent from this folder.
- Competitions are the `event` values in `lol/series.csv`: LCK, LCS, LEC, and LTA events listed in the local quality file.

## What this does not support

- Jungle pathing heatmaps. The end-state feed used here does not provide a timed position sequence.
- Gold difference at 10 or 15 minutes. Those timestamps are not in the mapped end state.
- First-dragon rates from `completedFirst` objective flags. Those flags are not treated as exclusive first-dragon control.
- Jungle pathing. End-state coordinates are one position per player, not a timed path.
- First blood is usable: every eligible game had exactly one team with first kill. Cloud9 recorded first blood in 80 of 142 games.
- First tower is usable only when exactly one team has `destroyTower.completedFirst`. That happened in 1,552 of 1,695 games. The other 143 games are omitted from the first-tower sample.
- Void-grub first completion is shown only when exactly one team has the flag and the other team's flag is known.
- Jungle champion is inferred from the neutral-minion gap. In this rebuild the rule assigned a champion that was also in the team's picks for 3,390 of 3,390 team records. That is an inference, not a GRID role label.

## Public boundary

The public snapshot remains the committed Cloud9 aggregate. League rows, series reconstructions, and player identifiers stay local.
