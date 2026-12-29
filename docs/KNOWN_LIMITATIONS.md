# Known limitations

- Role pools used by the public desk are illustrative champion-role tags or coach-entered lists. They are not a live Cloud9 or opponent roster.
- Authorized GRID player rows are loaded only when the official data folder is present on the local machine. The public deployment does not include those rows.
- Observed pick frequency is not mastery, comfort, or expected win probability.
- Historical recommendation comparisons on the inspected 53-series sample do not establish a reliable predictive advantage over simple frequency baselines.
- The previously inspected chronological split is not an untouched holdout.
- Joint coverage counts filled future role slots. Two feasible plans can still differ in remaining options, contested champions, and flex contention.
- An explicit off-meta override can lock a Fearless-legal draft that the configured pools cannot assign to five roles. The override does not repair the role assignment.
- Opponent role information is unknown when no pool is configured. In that case lock checks Fearless rules and does not invent opponent roles.
- Champion portraits load from a local Data Dragon 16.24.1 cache, then the official CDN. If both fail, the desk falls back to a text mark.
- Loading authorized local GRID player rows in a production `next start` process exhausted the default Node heap on this machine. The same load completed when the process was started with a 4 GB heap. The public host does not load those rows.
- Public player identities are hypothetical role labels. They are not Cloud9 or opponent roster records.
- The Game 5 exercise is a labelled hypothetical plan, not a historical Cloud9 series.
