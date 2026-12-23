"use client";

import { championName } from "@/lib/data/champions";
import type { TendencyPack } from "@/lib/types";
import { EvidenceChip } from "./EvidenceChip";

export function TendencyPanel({
  pack,
  loading,
}: {
  pack: TendencyPack;
  loading?: boolean;
}) {
  return (
    <section className="section-anchor rise-in space-y-5" aria-labelledby="tendencies-heading">
      <header className="flex flex-col gap-3 border-b border-[var(--line)] pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
            Step 1 · Opponent tendencies
          </p>
          <h2
            id="tendencies-heading"
            className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-ink"
          >
            What they ban and pick
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Each row is a champion frequency. The chip shows count/sample size, then
            the rate. Use this to choose bans before you lock a Fearless plan.
          </p>
        </div>
        <p className="text-sm leading-relaxed text-muted sm:max-w-xs sm:text-right">
          {loading
            ? "Loading draft sample…"
            : `${pack.matchCount} drafts · ${pack.dateRange.from || "no dates"} → ${
                pack.dateRange.to || "no dates"
              }${pack.patchFilter !== "all" ? ` · patch ${pack.patchFilter}` : " · all patches"}`}
        </p>
      </header>

      {loading ? (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          Loading opponent drafts. Tendencies will update when the sample is ready.
        </p>
      ) : pack.matchCount === 0 ? (
        <p className="rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-muted">
          No drafts in this sample. Choose another opponent or patch window.
        </p>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <TendencyList
              title="Priority bans"
              meaning="Champions this opponent bans most often."
              rows={pack.topBans}
            />
            <TendencyList
              title="Priority picks"
              meaning="Champions this opponent plays most often."
              rows={pack.topPicks}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <TendencyList
              title="Blind / early priorities"
              meaning="Heuristic: the first two picks in their draft."
              rows={pack.blindPriorities}
            />
            <div>
              <h3 className="text-sm font-semibold text-ink">Ban → answer</h3>
              <p className="mb-2 text-sm text-muted">
                If we ban one of their common picks, what they actually play next.
                Sample is the number of drafts where we banned that champion.
              </p>
              {pack.answersAfterBan.length === 0 ? (
                <p className="text-sm text-muted">
                  Not enough repeated ban samples yet to show reliable answers.
                </p>
              ) : (
                <ul className="space-y-2">
                  {pack.answersAfterBan.slice(0, 5).map((row) => (
                    <li
                      key={`${row.bannedChampionId}-${row.answerChampionId}`}
                      className="flex flex-col gap-2 border-b border-[var(--line)] py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span>
                        <span className="text-muted">When we ban </span>
                        <strong>{championName(row.bannedChampionId)}</strong>
                        <span className="text-muted">, they play </span>
                        <strong>{championName(row.answerChampionId)}</strong>
                      </span>
                      <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-sm border border-[var(--line-strong)] bg-white/80 px-4 py-3">
            <h3 className="mb-2 text-sm font-semibold text-ink">
              Fearless later-game notes
            </h3>
            <p className="mb-2 text-sm text-muted">
              Compares Game 1 with Games 3–5, when early picks are already spent.
            </p>
            <ul className="space-y-1.5 text-sm leading-relaxed text-ink/90">
              {pack.gameIndexShiftNotes.map((note) => (
                <li key={note} className="flex gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan"
                    aria-hidden="true"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}

function TendencyList({
  title,
  meaning,
  rows,
}: {
  title: string;
  meaning: string;
  rows: TendencyPack["topBans"];
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mb-2 text-sm text-muted">{meaning}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No champions in this list yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.slice(0, 6).map((row) => (
            <li key={row.championId}>
              <div className="flex items-center justify-between gap-3 py-1 text-sm">
                <span className="min-w-0 font-medium break-words">
                  {championName(row.championId)}
                </span>
                <EvidenceChip count={row.count} sampleSize={row.sampleSize} />
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-ink/10"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-cyan"
                  style={{ width: `${Math.max(4, row.rate * 100)}%` }}
                />
              </div>
              {(() => {
                const later = ([3, 4, 5] as const)
                  .map((g) => {
                    const bucket = row.byGameIndex[g];
                    if (!bucket || bucket.sampleSize === 0 || bucket.count === 0) {
                      return null;
                    }
                    return `G${g} ${Math.round(bucket.rate * 100)}% (n=${bucket.sampleSize})`;
                  })
                  .filter(Boolean);
                if (later.length === 0) return null;
                return (
                  <p className="mt-1 text-xs text-muted">Later games: {later.join(" · ")}</p>
                );
              })()}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
