# Data-use notes

Sources checked for this release candidate:

- GRID starter `LICENSE.md`: Data includes derivatives that still contain or allow reconstruction of the feed. Section 3(a) prohibits redistributing the Data, or any part or derivative of it, to a public repository or website. Section 4(b) allows showing results, statistics, charts and other outputs to judges, and instructs projects to load the Data from the starter rather than bundle it. Section 9 states that `LICENSE.md` controls over other summaries if they conflict.
- GRID starter `README.md`: states that code, charts, screenshots and aggregate results may be committed, while raw files and derived extracts must stay out of the repository.
- Conservative public policy: because `LICENSE.md` controls, this release does **not** add any new GRID-derived league extracts, match rows, timestamps, or player-level aggregates to the repository or public Vercel bundle. The public host keeps only the already-committed 142-game Cloud9 aggregate snapshot, adds a baseline comparison computed strictly within that committed snapshot, and provides an independently authored **Synthetic historical exercise** (fictional teams, fictional series, zero GRID records) for interactive time-travel and period comparison in public mode.

## What production may show

| Information | Public production | Reason |
|---|---|---|
| Aggregated opponent champion selection counts already in the committed snapshot (`n >= 5` only) | Yes | Aggregate results only; scopes with `< 5` games (`MIN_PUBLIC_GAMES = SOLID_SAMPLE`) are suppressed so single-game or tiny scopes cannot reconstruct a match's picks, bans, and game index |
| Exact `dateRange` (`YYYY-MM-DD`) on public scopes | No | Match-level dates can identify/reconstruct restricted records; public payloads expose coarse 4-digit year only (or omit dates) |
| Riot Data Dragon champion square portraits | Yes | Riot developer policy lists Data Dragon static assets as usable by third-party products; the desk caches the 16.24.1 squares locally and shows the required legal boilerplate |
| Illustrative champion-role tags in `c9-pool.ts` | Yes | Hand-authored, labelled as not roster data |
| Coach-configured profiles | Yes, only in the local browser | Entered by the coach, not GRID rows |
| Historical player display names | No | Player identity from the restricted feed |
| Aggregated player-level champion frequencies | No | Player-level extracts can reconstruct restricted records |
| Inferred role distributions from player-game rows | No on the public host | Derived from restricted player rows |
| Raw match events, roster files, feed identifiers, timestamps | No | Restricted Data |

Removing a name does not make a reconstructable extract redistributable. Aggregate team results already permitted by the starter README remain allowed.

## Public snapshot threshold (`MIN_PUBLIC_GAMES = 5`)

Before this hardening pass, `src/lib/data/scout-snapshot.json` contained 57 opponent+patch scopes of which 41 had fewer than 5 games and 8 had exactly 1 game (for example, `fly/15.8` exposed one game's full bans, picks, game index, and exact date), alongside exact `YYYY-MM-DD` `dateRange` values. Under `LICENSE.md`, derivatives that allow reconstruction of a match are restricted Data.

`src/lib/data/scout-snapshot.ts` now enforces `MIN_PUBLIC_GAMES = SOLID_SAMPLE` (5) in both snapshot generation (`buildOpponentScoutSummaries`, `buildScoutSnapshot`) and runtime payload construction (`scoutSnapshotApiPayload`):

- Inside those sub-tables, a champion count from 1 to 4 is withheld with its dependants (opportunities, series counts, decayed weights). It is suppressed per opponent before population sums, and child scopes are withheld where subtraction from a parent would recover a small value. Small "unavailable" tallies are rounded to zero. `scripts/sanitize-committed-snapshot.ts` applies the same rules to the committed file. Commits made before this change still contain the unsuppressed cells.
- Any opponent+patch summary or `recommendationDataset` sub-table (`populationByOpponent`, `opponentAll`, `recent`, `byPatch`, `byGameIndex`, `byPatchAndGame`) with fewer than 5 games is omitted, including all-patch opponent scopes (LOUD has 2 games).
- Public payloads are constructed from explicit field allowlists rather than copying internal objects.
- Exact `YYYY-MM-DD` match dates are stripped from `dateRange` and `trainedThrough` and reduced to a coarse 4-digit year only (or empty string). `snapshotDate` remains generation metadata, not a match date.
- When a suppressed opponent or patch scope is requested, the UI displays `"Not enough games to show publicly (n<5)"` rather than falling back to other data.
- Run `npm run snapshot:generate` with authorized local GRID files to regenerate the committed `scout-snapshot.json` under this threshold.

## Runtime rule

`/api/scout` attaches player intelligence only when authorized local GRID files are present on that machine. The public snapshot is unchanged. A host without those files serves the Players tab from illustrative tags and coach-entered profiles.

`/api/history` serves local league scopes, separated historical populations, and historical replay only when the authorized folder is present and `.local-cache/` has been built. Those files are gitignored. The public host returns an unavailable response and does not load the reconstruction.
