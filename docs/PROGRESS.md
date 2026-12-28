# Product upgrade progress

Worktree: `fearless-product` · branch: `product-upgrade` · base: `2f255e8`

## Verified decisions

- The GRID starter permits its proprietary feed only for this hackathon and prohibits redistribution. Player-game rows are read from the separate local data directory; new player intelligence is generated only by the development API and is not written to the public snapshot.
- The feed contains roster joins, ordered draft actions and final per-player box-score fields, but no authoritative role label. Jungle/support hints use full-game stat rules; top/mid/bot hints use curated champion-role tags and remain explicitly inferred or unknown.
- Series-wide role feasibility is a maximum matching between future role/game slots and unique champions. A flex pick has one unit of global capacity; bans consume none.
- Public competitor descriptions already include series pool forecasts and player scouting. This work should not claim either general capability is unique; the product distinction is the inspectable, current-state counterfactual and its role-slot constraint explanation.

## Implemented

- Added exhaustive-comparison tests and the matching-based feasibility core.
- Added local roster/player extraction, conservative role hints, player aggregates, replacement observations, and current-roster status.
- Added isolated counterfactual results and coverage for pick/ban spending, future-plan conflicts, locked-game protection, and Bo3/Bo5 demand.
- Added a local-only development API path; the committed aggregate snapshot remains free of player intelligence.

## Done since

- Player scouting and role matrix panels (local-only data), scenario simulator panel with coach pools and pool depth.
- Dark coaching workspace: compact sticky header, G1–G5 status strip, team-coloured slot lists, tabbed analysis column; print stays light.
- Fixed patch-scope labelling, stale backup branch selection, same-day nested selection, and the full-opponent-list message.
- Report adds future pool check and player threats; still one A4 page.
- `docs/PRODUCT.md` documents data capability, algorithm, verification and demo.

## Remaining / known gaps

- No unlock flow; roles beyond jungle/support remain inferences; player data is unavailable in production by licence.
