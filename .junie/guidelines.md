# Junie guidelines — Fearless Series Desk

- Keep implementation aligned with the existing Next.js 15 App Router in `src/app`, React 19 client components in `src/components`, and domain/data modules in `src/lib`.
- Use strict TypeScript and the existing `@/*` alias for `src/*`; avoid adding dependencies for features already covered by the current stack.
- Style with Tailwind CSS 4 utilities and the shared theme/print rules in `src/app/globals.css`; keep the one-page print sheet compact and evidence readable.
- Keep data flow stateless: the desk uses local React state, `/api/scout`, GRID-shaped local/offline draft data, and seeded demo fallbacks; there is no database or authentication layer.
- Preserve domain boundaries: Fearless rules belong in `src/lib/fearless`, tendency aggregation in `src/lib/tendencies`, and confidence-aware interpretation in `src/lib/insights`; UI changes should not duplicate or silently alter those calculations.
- Add or update focused tests with Vitest (`npm test`); Vitest runs in Node and shares the `@/*` source alias. Validate broader changes with `npm run build` and `npm run lint`.
- Keep coaching language clear and compact, and ensure every displayed tendency rate includes its count/sample size and appropriate confidence treatment.
- Prefer coach language: priority ban, answer, flex, blind, spent, pocket.
- Never show a winrate or tendency percentage without sample size.
- Fearless: picks spend champions for the series; bans do not.
- Keep the demo spine: overview → scouting evidence → Game 5 tradeoff → apply or undo → draft locks → printable report.
- Do not add a live winrate orb as the hero metric.
- Fearless UI must distinguish assigned C9 picks, opponent picks, bans, spent champions, and remaining backups. Do not treat a champion C9 already selected as a lost resource.
- Public production may show committed team-level aggregates, illustrative role tags, and coach-entered profiles. Do not publish GRID player names, player ids, or player-level frequencies.
- Champion portraits may use Riot Data Dragon square assets with the required Riot legal boilerplate and an initials fallback. Do not bundle raw GRID files.
- Keep the interface a compact coaching workstation. Prefer IBM Plex, high contrast, and tabular numerals. Do not add marketing heroes, fake confidence scores, or win probabilities.
- Validate UI changes with `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`. Do not weaken existing tests to make a redesign pass.
- A feasible assignment is not a prediction that the lineup wins.
