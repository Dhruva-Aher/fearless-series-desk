# Methodology — Fearless Series Desk

## Problem

Cloud9 LoL coaching prep for Fearless series still fragments across spreadsheets, VODs, and memory. Game 1 plans break when champions are spent; Game 3–5 answers need opponent tendencies **with sample sizes**, not vibes.

## Approach

1. **Normalize drafts** into a GRID-shaped `HistoricalDraft` model (picks, bans, side, patch, series game index, spent-entering).
2. **Compute tendencies** as frequency tables with explicit `count / sampleSize` evidence chips, split by Fearless game index.
3. **Treat the series as first-class state** — a Fearless state machine spends picked champions across G1→G5 (bans do not spend).
4. **Gate every plan through C9 pool tags** (main / pocket / none) so empty playability plans are red-flagged before lock-in.
5. **Export a one-pager** coaches can print or share — bans, picks, win conditions, branches, spent watchlist.

## Fearless rules (implementation)

- Champions **picked** in a series game are unavailable for the remainder of the series for either side.
- **Bans do not** remove champions from the Fearless pool.
- Locking G*n* spends **both sides' picks** into `spentChampions` and advances the active game index.
- Planned picks that collide with the spent pool are blocked at lock time and highlighted as pool stress.

## Tendency definitions

| Signal | Definition |
|--------|------------|
| Priority bans | Frequency of champion in opponent ban list |
| Priority picks | Frequency of champion in opponent pick list |
| Blind / early priority | Heuristic: first two picks in their draft |
| Ban → answer | Drafts where we banned one of their priority picks; rates are what they actually picked in those drafts (sample = times we banned that champ, min n=2) |
| G3+ shift notes | Compare G1 vs G3+ pick rates; call out rises ≥ 15pp when samples exist |

## Data provenance

The desk prefers official hackathon GRID LoL event files from a local clone of `stl-hackathon-2026-grid-starter` (`src/lib/grid/local-files.ts`). It keeps the last `includesFullState` series snapshot, maps `draftActions` through `src/lib/grid/map.ts`, and shows match count plus date range. Live GRID (`GRID_API_KEY`) is optional. Seeded drafts in `src/lib/data/drafts.ts` remain the offline fallback. GRID files stay outside this repository.

## What this is not

- Not a live winrate orb or pick-ban ML predictor (saturated vs 2025 winner + commercial tools).
- Not a generic analytics dashboard — the demo spine is opponent load → tendencies with *n* → Fearless tree → pool stress → one-pager.
