# Data-use notes

Sources checked for this release candidate:

- GRID starter `LICENSE.md`: Data includes derivatives that still contain or allow reconstruction of the feed. Section 3(a) prohibits redistributing the Data, or any part or derivative of it, to a public repository or website. Section 4(b) allows showing results, statistics, charts and other outputs to judges, and instructs projects to load the Data from the starter rather than bundle it. Section 9 states that `LICENSE.md` controls over other summaries if they conflict.
- GRID starter `README.md`: states that code, charts, screenshots and aggregate results may be committed, while raw files and derived extracts must stay out of the repository.
- Conservative public policy: because `LICENSE.md` controls, this release does **not** add any new GRID-derived league extracts, match rows, timestamps, or player-level aggregates to the repository or public Vercel bundle. The public host keeps only the already-committed 142-game Cloud9 aggregate snapshot, adds a baseline comparison computed strictly within that committed snapshot, and provides an independently authored **Synthetic historical exercise** (fictional teams, fictional series, zero GRID records) for interactive time-travel and period comparison in public mode.

## What production may show

| Information | Public production | Reason |
|---|---|---|
| Aggregated opponent champion selection counts already in the committed snapshot | Yes | Aggregate results already published by the existing snapshot |
| Riot Data Dragon champion square portraits | Yes | Riot developer policy lists Data Dragon static assets as usable by third-party products; the desk caches the 16.24.1 squares locally and shows the required legal boilerplate |
| Illustrative champion-role tags in `c9-pool.ts` | Yes | Hand-authored, labelled as not roster data |
| Coach-configured profiles | Yes, only in the local browser | Entered by the coach, not GRID rows |
| Historical player display names | No | Player identity from the restricted feed |
| Aggregated player-level champion frequencies | No | Player-level extracts can reconstruct restricted records |
| Inferred role distributions from player-game rows | No on the public host | Derived from restricted player rows |
| Raw match events, roster files, feed identifiers, timestamps | No | Restricted Data |

Removing a name does not make a reconstructable extract redistributable. Aggregate team results already permitted by the starter README remain allowed.

## Runtime rule

`/api/scout` attaches player intelligence only when authorized local GRID files are present on that machine. The public snapshot is unchanged. A host without those files serves the Players tab from illustrative tags and coach-entered profiles.

`/api/history` serves local league scopes, separated historical populations, and historical replay only when the authorized folder is present and `.local-cache/` has been built. Those files are gitignored. The public host returns an unavailable response and does not load the reconstruction.
