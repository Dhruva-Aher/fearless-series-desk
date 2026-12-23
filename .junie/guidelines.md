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
- Keep the demo spine: opponent → tendencies → series tree → pool stress → one-pager.
- Do not add a live winrate orb as the hero metric.
