# Coaching study: paper versus desk

**Status: not yet run. There are no results. Do not describe this study as evidence until it has been.**

## Question

Does the desk help a player or coach find a Game 5 vulnerability faster and more accurately than working on paper?

## Participants

Three to five competitive players, collegiate coaches or analysts. Record only a code (P1, P2, …), role and rank band. Tell each person it takes about 20 minutes, that answers may be published without their name, and that they can stop at any time. Continue only if they agree.

## Materials

- [Challenge A](CHALLENGE_A.md) and [Challenge B](CHALLENGE_B.md). Each has exactly three champions whose single ban breaks Game 5.
- A stopwatch and the public desk.

## Order

Each person does both challenges, one on paper and one with the desk. Rotate, so that neither the order nor the pairing favours one method:

| Participant | First | Second |
|---|---|---|
| P1 | A with desk | B on paper |
| P2 | A on paper | B with desk |
| P3 | B with desk | A on paper |
| P4 | B on paper | A with desk |
| P5 | A with desk | B on paper |

For a desk task, load the exercise yourself before handing over: **See how a Game 1 pick changes Game 5** for A, or **Explore Game 5 tradeoffs** for B. The front page states the answer to A, so participants must not see it before or during a paper task.

On paper, give no help beyond the rules on the sheet. Allow 10 minutes per challenge.

## Scoring

Run from the repository root. Do not show participants the key.

```bash
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts key
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts lineup A Gnar Sejuani Sylas Varus Bard
npm exec -- vite-node --config vitest.config.ts scripts/validation-kit.ts swap A 1 Karma Milio
```

Record one row per challenge in a copy of [scoresheet.csv](scoresheet.csv):

- seconds until the first correct threat, and until the participant finished
- correct threats found (of 3) and wrong ones named
- lineup legal (yes/no)
- swap legal (yes/no), and breaking bans left afterwards
- confidence (1–5), and the answer to question 5 in their words

## Reporting

Publish every participant's rows, including anyone who did worse with the desk or stopped early. With five people or fewer, report counts and ranges only, with no significance tests or percentages of improvement.

## Limits to state with any result

- The desk displays the answer for much of challenge A, so the desk condition measures whether people can find and understand it, not whether they reason better.
- Each person sees both rule sets, so the second task benefits from practice.
- The two challenges are not proven equally hard. Challenge A has locked games and a repair search; challenge B does not.
- Pools are hypothetical and nothing here measures match outcomes.
