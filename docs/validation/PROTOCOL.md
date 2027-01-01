# Coaching study: paper versus desk

**Status: not yet run. There are no results. Do not describe this study as evidence until it has been.**

## Question

Does the desk help a player or coach find a Game 5 vulnerability faster and more accurately than working on paper?

## Participants

Four competitive players, collegiate coaches or analysts (or eight). The order table below is balanced only in multiples of four; if you end with another number, say the design is unbalanced. Assign people to rows at random.

Exclude anyone who has seen this repository or the desk: the answers are public in both. Record only a code (P1, P2, …), role and rank band. Tell each person it takes about 25 minutes, that answers may be published without their name, and that they can stop at any time. Continue only if they agree.

## Materials

- [Challenge A](CHALLENGE_A.md) and [Challenge B](CHALLENGE_B.md), printed. Hand out only these.
- A stopwatch and the public desk.

## Order and tool use

Each person does both challenges, one on paper and one with the desk:

| Participant | First | Second |
|---|---|---|
| P1 (and P5) | A with desk | B on paper |
| P2 (and P6) | A on paper | B with desk |
| P3 (and P7) | B with desk | A on paper |
| P4 (and P8) | B on paper | A with desk |

Across four people each method, each challenge and each position is used equally often.

For a desk task, load the exercise out of the participant's sight: **See how a Game 1 pick changes Game 5** for A, or **Explore Game 5 tradeoffs** for B. The front page states the answer to A. Do not let the participant reload or leave the exercise, and close the tab afterwards. The participant gets the printed sheet in both conditions.

On paper, give no help beyond the rules on the sheet. Start the stopwatch when the sheet is turned over, and stop at 10 minutes; mark unfinished answers as timed out.

**Readiness check (desk task on challenge A only).** After the timed part, and with the exercise still open, read out: *"Your support cannot play Bard. Does picking Milio instead of Karma in Game 1 still protect Game 5? Why?"* Allow 3 minutes; they may use the readiness controls. Correct: **no**, and the reason names that Karma is then the only support left for Game 5 while another role may also need it. Record `readiness_answer` (correct/incorrect), `readiness_seconds` and `named_remaining_risk` (yes/no). Ask it last for that participant's challenge A, because it reveals how the swap works.

After that, ask how useful the recommendation was for preparing a series (1–5) and record `usefulness_1_5`. Then ask: *Would you use a tool like this to prepare a series? Why or why not?*

## Scoring

Run from the repository root, away from participants.

```bash
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts key
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts lineup <A|B> <five champions>
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts swap A <game> <champion out> <champion in>
```

Quote names with spaces, such as `"Xin Zhao"`. Record one row per challenge in a copy of [scoresheet.csv](scoresheet.csv):

- seconds until the first correct threat, and until the participant finished
- correct threats found (of 3) and wrong ones named
- lineup legal (yes/no)
- challenge A only: swap legal (yes/no), and breaking bans left afterwards
- confidence (1–5), and on one row, the closing answer in their words

## What can be compared

Compare the desk with paper on threats found, wrong threats, lineup legality and time. **Do not compare the swap question between methods or challenges.** It exists only for A, because no single earlier swap reduces B's breaking bans.

## Reporting

Publish every participant's rows, including anyone who did worse with the desk or stopped early. Report counts and ranges only, with no significance tests or percentages of improvement.

## Limits to state with any result

- The desk displays the answer for much of challenge A, and less directly for B, so the desk condition measures whether people can find and understand it, not whether they reason better. Report A and B separately as well as together.
- Each challenge has three breaking bans, in three roles with one champion left. They are still not proven equally hard: B's pools are larger to read (seven champions per role), and A has a champion who fills four roles.
- The second task benefits from practice. Counterbalancing spreads this across methods but does not remove it.
- Pools are hypothetical and nothing here measures match outcomes.
