# Product upgrade progress

Worktree: `fearless-product` · branch: `product-upgrade` · reviewed base: `7268e34`

## Completed

- Legal scenario substitutions. A full pick or ban list no longer projects an eleventh champion. A replacement releases the previous pick.
- Joint two-team matching with one global champion capacity, independent upper bounds, min/max team coverage, and Hall witnesses.
- Production Players tab works without GRID files through labelled illustrative role tags and coach-entered profiles. Local GRID files still enable historical player intelligence on that machine only.
- Shared champion browser, workspace navigation, and a Bo5 Game 5 tradeoff exercise using the live scenario engine.
- Data-use notes in `docs/DATA_USE.md`.

## Decisions

- Player-level GRID aggregates and names stay off the public host.
- Champion portraits are not bundled; text marks are used.
- The Bo5 exercise uses illustrative pools and reserves later planned picks. Those assumptions are labelled. Computed coverage is not a strategy prediction.

## Verification

See the release report for commands and browser measurements from this pass.
