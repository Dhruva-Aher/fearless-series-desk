# Product notes — scenario simulator, player scouting, redesign

Branch `product-upgrade` (worktree `fearless-product`), based on `2f255e8`.

## What the official GRID starter supports (verified locally)

| Field | Source | Coverage in C9 sample | Used for |
|---|---|---|---|
| Player ↔ champion per game | `meta/rosters.csv` (`player_id`, `character_name`) joined to the feed's final state | 1,420 / 1,420 player-game rows; 142 / 142 games | Player profiles, current lineup |
| Stable player id | roster + feed `player.id` | all rows | Grouping only; never serialized to the client |
| Full ordered draft with drafting team | feed `draftActions` | all games | "Unavailable before this player's pick" |
| Per-player minions, neutral monsters, vision | feed final state `unitKills`, `visionScore` | all rows | Jungle/support role hints |
| Role / position label | **not present** | — | Inferred, labelled |
| Laning positions | **not present** in the LoL feed | — | — |

Role labels are hypotheses, never GRID facts:

- **Jungle** — the player with the most neutral-monster kills, by a clear margin.
- **Support** — lowest lane minions and highest vision, both by clear margins.
- **Top / mid / bot** — assigned only when curated champion-role tags give a unique best assignment; otherwise left unknown. Roster order is never used, because 167 of 282 players appear at more than one index.

On the C9 sample, 568 rows are stat-derived, 452 champion-inferred and 400 unknown.

**Licensing:** the starter README forbids redistributing the feed or reconstructable derivatives, and allows aggregate results. Player profiles are built only when authorized local GRID files exist on that machine. The committed snapshot contains no player names, ids, or player-level counts. Without those files, the Players tab uses illustrative role tags and coach-entered profiles. See `docs/DATA_USE.md`.

## Series scenario simulator

Question: *"If we make this draft decision now, what options do we lose later in the series?"*

For one champion it compares four branches from the same current plan:

- **Use now** — C9 picks it.
- **Preserve** — neither side picks it.
- **They take it** — the opponent picks it.
- **Ban** — it is banned this game.

Every branch first removes the champion from this game's lists, so all four start from the same base. It then treats the active game as locked: picks by either team are spent, bans are not. When the target list is already full, the coach must choose a replacement. A complete hypothetical draft always contains ten distinct picks. Applying goes through the existing engine and needs `window.confirm`; locked games cannot be changed. Joint coverage matches both teams against one champion capacity.

Each branch reports:

- Future C9 role slots coverable, overall and per role, with live options.
- The naive option count, shown next to the matching result.
- New future-plan conflicts, using the existing `validateGamePlan`.
- Backup branches invalidated.
- The opponent's observed role slots coverable.
- Critical champions: single-use champions whose loss lowers coverage.

### Algorithm

Feasibility is a maximum bipartite matching: future (role, game) slots on one side, unique live champions on the other. Edges come from the role pool, and each champion has capacity 1. It is solved with augmenting paths (Kuhn's algorithm), which suits the size: at most 20 slots and about 70 champions. A flex champion can fill only one slot across the series, and naive per-role counting misses this. A test shows a case where naive counting says 5/5 but only 4/5 is feasible.

Correctness: unit cases for flex reassignment, single use, shortage and critical champions, and Bo3/Bo5 demand. In addition, 30 deterministic fixtures were checked against exhaustive enumeration (`feasibility.test.ts`).

Performance, measured on real FlyQuest local pools with the sample plan: 0.5–2 ms per scenario, four scenarios per render, on the main thread. No exhaustive search runs in the browser.

### Pool sources (always labelled)

1. **Observed GRID pools** (local only) — champions the latest observed lineup played in a role, with an optional depth threshold of 1+, 2+ or 3+ games. Depth counts repetition, not skill.
2. **Coach-entered pools** — versioned `localStorage`; unknown champion names are rejected; can be reset.
3. **Illustrative demo pools** — the existing hand-made C9 tags. The opponent fallback places opponent picks from the scouting sample by their curated role tags.

### A real bottleneck it surfaces

Set-up: FlyQuest sample plan, Game 1, observed pools at **3+ games in role**.

- C9's current bot player (Tactical) has only **Ezreal** at that depth.
- Every branch therefore covers bot in only 1 of 2 later games (9/10 slots), and Ezreal is flagged as the champion the coverage depends on.

At 1+ games the same pools cover everything. This shows the shortage is about repeated depth, not raw availability. The finding comes from computation, not hard-coding.

On the same data, a Bo3 using all observed picks shows no decision-level differences, and the panel says so.

## Fixed issues

- **Patch scope mislabelling** — rankings now report what evidence the model actually used. For FlyQuest, patch 16.16 has 2 games, and the deployed models ignore patch and use all 32 opponent games; the label says so (`ModelRanking.scope`).
- **Stale backup branch** — the branch editor derives its selections from current legal options, so a removed denied pick clears and *Add branch* is disabled.
- **Same-day nested selection** — the outer model-selection history now excludes series from the same calendar day (`nestedValidationGroups`). The published 99-decision benchmark is unchanged.
- **"No historically observed champion is currently legal"** — this message appeared when the opponent pick list was simply full. It now says the five picks are already planned.

## Limitations

- Roles are inferred. Top/mid/bot rely on curated tags that cover about 60 champions.
- C9 player history covers only the nine tracked opponents.
- Feasibility means a legal assignment exists under the stated pools. It does not mean the draft is good, and it does not model blind/counter order or the opponent's future choices.
- Player scouting is not available on the deployed site, because of the data licence.
- Replacement rows are associations, not causal claims.

## Three-minute demo (implemented features only)

1. Open the desk. It lands on FlyQuest in a Bo3; the header shows the snapshot provenance and the 32-game sample. In **Right now**, show the pick/ban shortlists with x/32 counts and the evidence-scope line.
2. Switch to patch 16.16 and show the "Filter: patch 16.16 (2 games) … uses all opponent history (32 games)" line.
3. Load the sample plan and walk the G1 board: team-coloured slots, spent and banned states, capacity messages.
4. **Players** (local run): show the FlyQuest lineup, inferred roles with their sources, counts, and replacement observations.
5. **What-if**: pick K'Sante and set depth to 3+. Bot is short in every branch, and Ezreal is the critical champion. Compare the naive count with the matching result.
6. Lock Game 1. The strip updates and 10 champions are spent; on Game 2 the scenario covers a single later game.
7. Click **Print report**: one A4 page with the future pool check and player threats.
