# Demonstration script

Target length: under three minutes. Use only behavior present in the desk. Do not claim win probability, roster mastery, or a predictive advantage. The Game 5 pools are hypothetical.

Start from a fresh browser session at the public desk. The desk opens on **Overview** for Cloud9 versus FlyQuest, Bo3.

Verified on the local production build at 1440×900. Counts below are scenario counts from that run, not stored slogans. If the coach changes a pick, ban, or budget, read the recalculated panel.

## Team Liquid resilience workflow (about 60 seconds)

The pools in this exercise are hypothetical coaching assumptions, not Cloud9 or Team Liquid rosters. Counts are scenario counts, not probabilities.

1. Open **Series controls** and click **Compare resilience repair (TL)**. Games 1–4 are locked with 40 spent champions. Game 5 is open.
2. Read the **Before** panel at budget one: 3 of 17 valid opponent actions break the plan (Gnar, Sylas or Varus banned).
3. Click **Run counterfactual search**. Two Game 1 swaps remove all three breaks: Karma → Bard and Karma → Milio.
4. Click **Apply G1 Karma → Bard**. The verify step reads 3 → 0 breaks, 16/16 matched scenarios surviving (one original action is no longer legal).
5. Under **Can your players do it**, mark **Bard, support** as **Can’t play**. The desk says no tested change helps: either swap needs a support who can play both Bard and Milio. Change the mark to **Needs practice** and the recommendation becomes conditional (Karma → Bard plus Bard practice, 0 of 17 breaking). Clear the mark.
6. Click **Print coaching handoff** for the one-page summary.
7. Click **Switch to G1 Karma → Milio**, then **Restore G1 Karma**. Later-game edits are kept; a swap that would reuse a champion you placed later is refused with the reason.
6. Set the budget to two and search again. Total breaking scenarios go from 50 to 11. Of those, breaks that need exactly two actions go from 47 to 11.

The ban watchlist lists published Team Liquid ban counts, plus any opponent bans you record under **Draft → observed opponent bans**. It is not a validated forecast: do not quote an accuracy figure for it, and do not present the offline 63.54% benchmark as this screen's performance. The exposure score is a heuristic ordering aid, not a risk probability.

## 0:00–0:20 — The coaching problem

Point at the opponent, format, and the primary coaching decision. On the fresh Bo3 desk the decision is the historical ban frequency: FlyQuest most often banned Ziggs, 14/32. Say this is a sample frequency, not a prediction of the next draft.

## 0:20–0:40 — Opponent evidence

Show Ziggs 14/32 and Rumble 6/32. On the public host this is the hardened Cloud9 aggregate snapshot: 140 published Cloud9 games across 8 tracked opponents (LOUD omitted at `n<5`; scopes below 5 games and exact match dates suppressed), 32 against FlyQuest. Local league scopes and historical replay stay unavailable without the authorized GRID folder.

## 0:40–1:20 — Load the Game 5 tradeoff and stress the plan

Click **Explore Game 5 tradeoffs**. Keep Game 1 on Sejuani.

Expected open-plan read:

- Game 5 jungle if Sejuani stays: Graves, Kindred.
- Game 5 jungle if Kindred is used: Graves, Sejuani.

On Overview, set the disruption budget to one opponent action. In the verified run the projected plan tested 15 legal action sets, 12 survived, and 3 broke. The witness was a Game 5 Aphelios ban that left bot with no remaining champion. The break count is the number of tested action sets that failed.

Set the budget to two. The same open plan evaluated 114 valid sets, 68 survived, and 46 broke: 3 single-action and 43 two-action. Four opponent-infeasible pairs were excluded because the opponent could not complete five roles under its configured pools (Caitlyn + Samira on bot; Graves + Kindred, Graves + Nidalee, and Kindred + Nidalee on jungle). Six representative witnesses were stored. Do not describe 46 breaks as one witness, and do not count opponent-infeasible combinations as attacks against Cloud9.

## 1:20–1:55 — Intervention, repair, alternate branch

Preview the intervention, then preview the first repair: replace Zeri with Aphelios in Game 4. The same Game 5 Aphelios ban becomes structurally invalid after this repair (Aphelios is now spent in Game 4), rather than being counted as an ordinary survival. The matched comparison reused the original valid scenario identities. In the verified run the repaired plan still broke 2 of 14 still-valid original sets, and 1 original set was no longer structurally legal. The re-run found a remaining Game 5 LeBlanc ban. Say the repair is the smallest verified repair found, and that it can leave another break.

Apply the repair, confirm Game 4 now lists Aphelios, then **Undo last plan change** and confirm Zeri returns.

Apply **Kindred** in Game 1. The current call should say Kindred is planned and that Game 5 jungle if this plan holds is Graves, Sejuani. The user can still ban Graves, let the opponent take Graves, ban Lulu, or visit Game 1; the outlook recalculates.

Verified consequences after Games 1–4 are locked and Game 5 is still empty:

- Ban Graves: Game 5 jungle options become Kindred, with 2 distinct five-role assignments remaining.
- Opponent takes Graves: the same jungle reduction, and existing C9 selections stay in place.
- Ban Lulu: Game 5 jungle options become none, and support cannot cover five roles. The stress test reports the plan already infeasible.

## 1:55–2:25 — Complete, lock, print

Complete remaining roles, lock Game 5, and open **Report**. Both completed default branches printed as one landscape A4 page. The locked sheet says Game 5 is locked and the series is locked. It does not keep the instruction that Game 5 is left open.

A long custom win condition is truncated on the first page and continued under **Continuation · coaching notes**.

## 2:25–2:50 — Limits

Feasibility is unique-champion matching. When opponent pools are incomplete, the public desk checks Cloud9 only and does not treat missing opponent evidence as infeasibility. Survival counts are scenario counts. The Game 5 exercise is hypothetical. No professional team is claimed to use this desk. JetBrains evidence is the committed IDE configuration. This overhaul was not a Junie session.
