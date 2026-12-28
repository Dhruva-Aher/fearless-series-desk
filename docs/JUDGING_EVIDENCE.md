# Judging evidence

This note records what a judge can verify in the repository. It does not assign scores.

## Technological Implementation

- Fearless spending, bans, locks, and backup branches live in `src/lib/fearless`.
- Current-game role assignment lives in `src/lib/draft/composition.ts`. Locking uses the same assessment when role pools are supplied.
- Future coverage uses unique-champion matching in `src/lib/scenario/feasibility.ts` and joint matching in `src/lib/scenario/joint.ts`.
- Terminal role options, contested champions, and flex overlap are calculated in `src/lib/draft/resilience.ts`.
- Tests cover role-infeasible locks, the Game 5 exercise, and randomized assignment invariants.

JetBrains materials actually present:

- `.idea/` project files and run configurations
- `.junie/guidelines.md`
- `.air/README.md`
- `docs/AI_WORKFLOW_STORY.md`

No Junie session log, screenshot, or timestamped agent transcript is committed. Claims about specific Junie edits should be limited to those files.

## Design

The desk is a dark coaching workspace: opponent, format, patch, active game, draft board, and the series decision. The Game 5 exercise states the compared choices before the longer scenario table.

## Potential Impact

A coach can compare spending a champion now against preserving it, see which later role loses options, apply the alternative, undo it, and print the series sheet.

## Quality of the Idea

The product treats Fearless as a multi-game assignment problem. Champion count is not treated as role feasibility.

## Presentation

Use `docs/DEMO_SCRIPT.md`. The strongest path is **Explore Game 5 tradeoffs**, then apply, undo, and print.
