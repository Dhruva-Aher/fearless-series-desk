# Demonstration script

Target length: about 2 minutes 40 seconds. Stay under the official three-minute guidance.

This script uses only behavior present in the current desk. Do not claim win probability, roster mastery, or a predictive advantage.

Start from a fresh browser session. The desk opens on **Overview**.

## 0:00–0:20 — The coaching problem

Say that Fearless prep is a series problem: a champion picked now is gone later, and a full draft can still be illegal for the roles a team can actually field. Point at the persistent series line: opponent, format, game, and patch.

## 0:20–0:40 — Opponent preparation

On Overview, show FlyQuest's most observed ban and pick with their `count/sample` denominators, then the current ban and pick shortlists. Say these are historical set frequencies. Open **Scouting** if the judge wants the model evidence, sample size, and rolling-origin caveat.

## 0:40–1:05 — Draft planning and Fearless restrictions

Open **Draft**, or click **Load sample C9 vs FlyQuest plan**. Show C9 and the opponent side by side, that locking spends both teams' picks, and that bans do not spend. Selected champions stay visible above the champion browser.

## 1:05–1:50 — The signature multi-game decision

Click **Explore Game 5 tradeoffs**. The comparison is on the What-if screen. The optional guide can be opened or exited without leaving the exercise.

Read the computed banner: both Game 1 choices cover five roles. Keeping Sejuani leaves Graves and Kindred for Game 5 jungle, both contested by the labelled hypothetical opponent pool. Taking Kindred leaves Graves contested and Sejuani uncontested. Say the pools are hypothetical coaching assumptions, not a Cloud9 roster.

## 1:50–2:15 — Apply, undo, and Game 5

Click **Apply Kindred and preserve Sejuani**. Show Game 1 now contains Kindred. Click **Undo last plan change**, then apply again if the walkthrough needs the Kindred branch. Keep Sejuani is the other supported branch: lock Games 1–4 without applying Kindred.

On Game 5, optionally click **Opponent takes Graves**, then **Complete remaining roles**, then lock Game 5. Completion keeps any champion already selected. On the Sejuani branch with no extra picks, the filled board uses Graves and the outlook reports no backup jungler. On the Kindred branch, the filled board uses Sejuani and Graves remains a backup. Those lines come from the solver and the current plan. If the opponent already took Graves, completion leaves Graves on the opponent.

## 2:15–2:30 — Coaching report

Open **Report** or click **Print report**. The default printout is a one-page A4 landscape summary: opponent sample, game matrix, Game 5 outlook, spent champions, and assumption labels. Public player rows are absent. A long coaching note adds a continuation page. Print hides the desk chrome.

## 2:30–2:40 — Implementation, JetBrains, and limits

Say the feasibility result is unique-champion matching, not a match prediction. Player rows stay local. JetBrains evidence in this repository is the committed IDE configuration, Junie guidelines, and Air notes. Do not invent session logs that are not in the repository.
