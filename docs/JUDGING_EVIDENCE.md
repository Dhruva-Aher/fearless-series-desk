# Judging evidence

This note records what a judge can verify in the repository. It does not assign scores.

## Technological Implementation

- Fearless spending, bans, locks, and backup branches live in `src/lib/fearless`.
- Current-game role assignment lives in `src/lib/draft/composition.ts`. Locking uses the same assessment when role pools are supplied.
- Future coverage uses unique-champion matching in `src/lib/scenario/feasibility.ts` and joint matching in `src/lib/scenario/joint.ts`.
- Terminal role options, contested champions, and flex overlap are calculated in `src/lib/draft/resilience.ts`.
- Game 5 outlook distinguishes assigned C9 picks from unavailable champions in `src/lib/data/tradeoff-comparison.ts`.
- Tests cover role-infeasible locks, the Game 5 exercise, assigned Game 5 compositions, and randomized assignment invariants.

### Directly verifiable JetBrains materials

These files are present in the repository:

- `.idea/` project files
- `.idea/runConfigurations/` for `dev`, `test`, `draft-tests`, `typecheck`, `lint`, `build`, `analytics-backtest`, and `snapshot-generate`
- `.junie/guidelines.md`
- `.air/README.md`

The run configurations were added as portable project configuration. Their presence is not evidence that a particular historical session used them.

### Not present

No Junie session log, JetBrains Air transcript, IDE screenshot, or timestamped agent conversation is committed. Claims about specific Junie edits should be limited to files that actually exist.

The December 2026 product-quality overhaul of the interface, public sandbox, and demonstration was performed in this Cursor workspace. That work is not attributed to Junie, JetBrains Air, or a JetBrains IDE.

The later competitive overhaul added joint-completion regression tests, Series Stress Test, and a local corpus build. Those commands were run from the terminal. See `docs/JETBRAINS_EVIDENCE.md`. No new Junie transcript was created.

## Current engineering examples

| Problem | Tool used | Contribution | Test |
|---|---|---|---|
| Game 5 fill replaced an opponent Graves pick with a C9 Graves pick | Cursor workspace | Joint completion keeps existing selections and fills only empty roles | `joint-completion.test.ts`, `demo-plan.test.ts` |
| Game 5 outlook changed when the viewed tab changed | Cursor workspace | Outlook reads Game 5 series state, not `activeGameIndex` | `tradeoff-comparison.test.ts` |
| Public portraits fell back to initials for champions outside the curated list | Cursor workspace | Data Dragon keys and a local 16.24.1 square cache | `ddragon.test.ts` |

WebStorm is installed on the development machine. This session did not open WebStorm, Junie, or Air, and no IDE transcript was captured.

## Evidence still requiring an authorized JetBrains session

1. Open this repository in WebStorm.
2. Run the `draft-tests` configuration.
3. Inspect `src/lib/draft/joint-completion.ts` and the Graves preservation case.
4. Capture the test runner output.
5. If Junie is used, keep the actual conversation and the reviewed diff. Do not recreate either from this note.

## Design

The desk is a coaching workstation: Overview, Scouting, Draft, Players, What-if, and Report. The series context stays visible. The Game 5 exercise states the compared choices before the longer scenario table.

## Potential Impact

A coach can compare spending a champion now against preserving it, see which later role loses options, apply the alternative, undo it, and print the series sheet. The public host uses the committed aggregate snapshot and a labelled hypothetical player sandbox.

## Quality of the Idea

The product treats Fearless as a multi-game assignment problem. Champion count is not treated as role feasibility.

## Presentation

Use `docs/DEMO_SCRIPT.md`. The strongest path is **Explore Game 5 tradeoffs**, then apply, undo, and print.

## Evidence checklist for a future authorized JetBrains session

Capture these only if the session actually happens:

- WebStorm or IntelliJ project open on this repository
- A run of the `test` or `draft-tests` configuration
- A TypeScript inspection or debugger stop on a real defect
- A Junie or Air conversation that a human reviewed and corrected
- The resulting diff and the test that locked the correction

Do not substitute generated screenshots or invented transcripts for those artifacts.
