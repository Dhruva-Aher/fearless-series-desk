# Technical overview

Fearless Series Desk is a Next.js coaching workstation.

## Draft rules

Picks spend a champion for the rest of the series. Bans do not. Locked games cannot be edited.

## Role solver

`completeJointComposition` keeps existing selections, fills remaining slots, and reassigns unlocked flexible roles after each addition. Locked role assignments, when supplied, stay fixed. A result is accepted only when both teams can be matched to five distinct roles.

## Conflict diagnosis

`diagnoseRoleConflict` checks whether the mandatory selections can still be part of a five-role assignment. A Hall witness is returned when a role subset has too few champions.

## Stress test

`stressTestPlan` enumerates legal opponent bans and picks against the configured Cloud9 pool on the first unlocked game. Survival counts are scenario counts. A repair is rechecked with the same feasibility function.

## Data

The public snapshot is a Cloud9 aggregate. Broader authorized GRID ingestion writes only to `.local-cache/`, which is gitignored. Historical replay and the separated local scopes are served only when the local starter folder is present. Local ban-set evaluation is documented in `docs/LEAGUE_BACKTEST.md`.

## Verification

```bash
npm test
npm run strategy:verify
npm run typecheck
npm run lint
npm run build
```

Local authorized data, when present:

```bash
npm run corpus:build
npm run stress:utility
```

