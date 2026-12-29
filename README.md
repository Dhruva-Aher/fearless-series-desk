# Fearless Series Desk

**Cloud9 × JetBrains — Sky's The Limit Hackathon 2026 · Category 2 (LoL)**

Modular Fearless draft organizer for Cloud9 LoL coaching: opponent pick/ban tendencies with sample sizes, G1–G5 series tree, C9 pool stress, and a printable series one-pager.

## Quick start

```bash
npm install
# Official GRID files stay outside this repo. Clone once:
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
git -C ../stl-hackathon-2026-grid-starter sparse-checkout set meta lol
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Click **Explore Game 5 tradeoffs** for the series decision, or **Load sample C9 vs FlyQuest plan** for a Bo3 board.

The desk reads local GRID LoL event files when that folder exists. Do not copy `.zst`, `.jsonl`, or extracted GRID tables into this repository.

```bash
npm test      # Fearless engine + tendency tests
npm run build # production build
```

## Features

- **Opponent tendencies** — priority bans/picks, blind/early priorities, ban→answer transitions, Fearless G3+ shift notes; every rate shows `count/sampleSize`
- **Fearless series tree** — plan bans/picks per game; locking spends **both sides' picks** for the rest of the series (bans do not spend)
- **C9 pool stress** — main / pocket / none tags flag unplayable plans
- **Series one-pager** — print/export for Discord or paper
- **Series scenario simulator** — compare *use now / preserve / they take it / ban* for one champion; future role coverage uses unique-champion bipartite matching (see `docs/PRODUCT.md`)
- **Role-feasible drafts** — a complete composition must assign five distinct champions to five roles. A Fearless-legal draft with no jungler cannot be locked unless the coach turns on the explicit off-meta override
- **Game 5 exercise** — two role-feasible Game 1 junglers, Sejuani and Kindred, leave different Game 5 jungle options under the labelled hypothetical pools
- **Player scouting (local only)** — roster-joined player/champion history with labelled, inferred roles; built only from the authorized local GRID folder and never published in the snapshot
- **GRID drafts** — official local event files first, live `GRID_API_KEY` second, seeded offline drafts if neither is available

## JetBrains materials in this repository

The repository contains JetBrains project configuration under `.idea/`, Junie guidance in `.junie/guidelines.md`, and Air notes in `.air/README.md`. Those files support opening and running the project with JetBrains tools. They are not, by themselves, a session log.

No committed Junie transcript, Air conversation, debugger screenshot, or IDE inspection result is present. Later interface work in this workspace is not attributed to Junie, Air, or a JetBrains IDE. See `docs/JUDGING_EVIDENCE.md` and `docs/AI_WORKFLOW_STORY.md`.

## Docs

- [Methodology](docs/METHODOLOGY.md) — approach & Fearless assumptions
- [Demo script](docs/DEMO_SCRIPT.md) — under-three-minute walkthrough
- [Judging evidence](docs/JUDGING_EVIDENCE.md) — what can be verified
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [AI workflow story](docs/AI_WORKFLOW_STORY.md) — bonus prize write-up

## License

MIT — see [LICENSE](LICENSE).

## Disclaimer

Champion/team names are used for esports coaching analysis context. This is an unofficial fan/hackathon tool, not affiliated with Riot Games beyond permitted hackathon use of official GRID data when connected. Seeded demo data is illustrative.
