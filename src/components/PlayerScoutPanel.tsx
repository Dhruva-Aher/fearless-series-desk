import { championName } from "@/lib/data/champions";
import type { PlayerIntelligence, PlayerProfile } from "@/lib/insights/players";
import type { CompetitiveRole } from "@/lib/types";
import { RoleMatrix } from "./RoleMatrix";

const ROLE_LABEL: Record<CompetitiveRole, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot / ADC",
  support: "Support",
};

function roleSourceLabel(profile: PlayerProfile): string {
  if (profile.roleSource === "box-score") return "full-game stat hint";
  if (profile.roleSource === "champion-inferred") return "curated champion-role inference";
  return "role unknown";
}

function PlayerCard({ profile }: { profile: PlayerProfile }) {
  const rosterLabel = profile.currentRoster === true
    ? "Latest observed lineup"
    : profile.currentRoster === false
      ? "Historical roster"
      : "Latest roster ambiguous";

  return (
    <article className="min-w-0 border-t border-line py-3 first:border-t-0">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-semibold text-ink">{profile.name}</h4>
          <p className="mt-0.5 text-xs text-faint">
            {profile.games} game rows · {profile.seriesCount} series · last seen {profile.lastSeen}
          </p>
        </div>
        <span className={`rounded-sm border px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide ${profile.currentRoster === true ? "border-cyan/40 bg-cyan/10 text-cyan-ink" : "border-line text-faint"}`}>
          {rosterLabel}
        </span>
      </header>

      <p className="mt-2 text-xs text-muted">
        Role: {profile.primaryRole ? ROLE_LABEL[profile.primaryRole] : "Unknown"} · {roleSourceLabel(profile)}
        {profile.roleAgreement.sampleSize > 0
          ? ` · role inference repeated in ${profile.roleAgreement.matches}/${profile.roleAgreement.sampleSize} classified games`
          : " · no classified role rows"}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(10rem,0.8fr)]">
        <div>
          <p className="eyebrow">Observed champion picks</p>
          {profile.champions.length === 0 ? (
            <p className="mt-1 text-xs text-faint">No champion rows in this scope.</p>
          ) : (
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {profile.champions.slice(0, 6).map((champion) => (
                <li key={champion.championId} className="rounded-sm border border-line bg-surface px-2 py-1 text-xs">
                  <span className="font-medium text-ink">{championName(champion.championId)}</span>
                  <span className="ml-1.5 tabular-nums text-faint">
                    {champion.games}/{profile.games} · {champion.seriesCount} series · G1 {champion.game1} / later {champion.later}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-faint">
            Top three account for {profile.concentration.topThreeGames}/{profile.concentration.sampleSize} player-game rows; selection frequency is not a mastery rating.
          </p>
        </div>

        <div className="rounded-sm border border-line bg-surface px-2.5 py-2">
          <p className="eyebrow">When top pick was unavailable</p>
          {profile.replacementWhenUnavailable ? (
            profile.replacementWhenUnavailable.opportunities === 0 ? (
              <p className="mt-1 text-xs text-faint">No observed game where {championName(profile.replacementWhenUnavailable.primaryChampionId)} was unavailable before this player&apos;s pick.</p>
            ) : (
              <>
                <p className="mt-1 text-xs text-muted">
                  {championName(profile.replacementWhenUnavailable.primaryChampionId)} was unavailable before this player&apos;s pick in {profile.replacementWhenUnavailable.opportunities} observed game rows.
                </p>
                {profile.replacementWhenUnavailable.replacements.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-xs">
                    {profile.replacementWhenUnavailable.replacements.slice(0, 3).map((entry) => (
                      <li key={entry.championId} className="flex justify-between gap-2">
                        <span className="text-ink">{championName(entry.championId)}</span>
                        <span className="tabular-nums text-faint">{entry.games} / {entry.seriesCount} series</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-2 text-[0.68rem] leading-relaxed text-faint">
                  Observed alternatives only; this does not prove a ban or Fearless lock caused the choice.
                </p>
              </>
            )
          ) : (
            <p className="mt-1 text-xs text-faint">Insufficient player pick rows to compare alternatives.</p>
          )}
        </div>
      </div>
    </article>
  );
}

export function PlayerScoutPanel({
  intelligence,
  patch,
  opponentName,
}: {
  intelligence?: PlayerIntelligence;
  patch: string | "all";
  opponentName: string;
}) {
  if (!intelligence) {
    return (
      <section className="rounded-md border border-line bg-surface-raised p-4" aria-labelledby="player-scout-heading">
        <p className="eyebrow">Player intelligence</p>
        <h2 id="player-scout-heading" className="mt-1 text-lg font-semibold text-ink">Roster scouting</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Player identities and game-level rows are available only in the authorized local GRID feed. Production snapshots intentionally omit those restricted records and derived player profiles.
        </p>
      </section>
    );
  }

  const scope = intelligence.byPatch[patch] ?? intelligence.byPatch.all;
  const opponentPlayers = [...(scope?.opponentPlayers ?? [])].sort(
    (a, b) => Number(b.currentRoster === true) - Number(a.currentRoster === true) || a.name.localeCompare(b.name),
  );
  const c9Players = [...(scope?.c9Players ?? [])].sort(
    (a, b) => Number(b.currentRoster === true) - Number(a.currentRoster === true) || a.name.localeCompare(b.name),
  );
  const coverage = intelligence.coverage;
  const expectedGames = coverage.expectedPlayerGames / 10;

  return (
    <section className="space-y-4" aria-labelledby="player-scout-heading">
      <header className="border-b border-line pb-3">
        <p className="eyebrow">Local GRID player-game aggregates · {patch === "all" ? "all patches" : `patch ${patch}`}</p>
        <h2 id="player-scout-heading" className="mt-1 font-display text-xl font-bold text-ink">Player scouting</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Official roster joins identify player/champion rows; the feed has no authoritative role field. Selection history describes use, not skill, comfort or mastery.
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-sm border border-line bg-surface-raised px-2.5 py-2">
          <dt className="text-faint">Player-game rows</dt>
          <dd className="mt-1 tabular-nums font-semibold text-ink">{coverage.matchedPlayerGames}/{coverage.expectedPlayerGames}</dd>
        </div>
        <div className="rounded-sm border border-line bg-surface-raised px-2.5 py-2">
          <dt className="text-faint">Games with roster rows</dt>
          <dd className="mt-1 tabular-nums font-semibold text-ink">{coverage.gamesWithPlayerData}/{expectedGames}</dd>
        </div>
        <div className="rounded-sm border border-line bg-surface-raised px-2.5 py-2">
          <dt className="text-faint">Stat-derived roles</dt>
          <dd className="mt-1 tabular-nums font-semibold text-ink">{coverage.roleSources.boxScore}/{coverage.matchedPlayerGames}</dd>
        </div>
        <div className="rounded-sm border border-line bg-surface-raised px-2.5 py-2">
          <dt className="text-faint">Champion-role inferences</dt>
          <dd className="mt-1 tabular-nums font-semibold text-ink">{coverage.roleSources.championInferred}/{coverage.matchedPlayerGames}</dd>
        </div>
      </dl>

      <RoleMatrix c9Players={c9Players} opponentPlayers={opponentPlayers} opponentName={opponentName} />

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-md border border-line bg-surface-raised px-3 py-3" aria-label={`${opponentName} player profiles`}>
          <header className="mb-1 border-b border-line pb-2">
            <p className="eyebrow text-team-opponent">Opponent roster · selected matchup</p>
            <p className="mt-1 text-xs text-faint">{scope?.opponentGameRows ?? 0} player-game rows · source scope is {patch === "all" ? "all tracked patches" : `patch ${patch}`}</p>
          </header>
          {opponentPlayers.length === 0 ? (
            <p className="py-3 text-sm text-muted">No joined player rows are available for this opponent and scope.</p>
          ) : opponentPlayers.map((profile) => <PlayerCard key={profile.name} profile={profile} />)}
        </section>
        <section className="rounded-md border border-line bg-surface-raised px-3 py-3" aria-label="Cloud9 player profiles">
          <header className="mb-1 border-b border-line pb-2">
            <p className="eyebrow text-team-c9">C9 roster · tracked matchups</p>
            <p className="mt-1 text-xs text-faint">{scope?.c9GameRows ?? 0} player-game rows · tracked opponents only</p>
          </header>
          {c9Players.length === 0 ? (
            <p className="py-3 text-sm text-muted">No joined C9 player rows are available for this scope.</p>
          ) : c9Players.map((profile) => <PlayerCard key={profile.name} profile={profile} />)}
        </section>
      </div>
      <p className="text-xs leading-relaxed text-faint">
        Replacement rows are descriptive associations. The starter does not provide complete player-role labels or enough context to claim a ban caused a later pick. GRID data and derived player profiles are only used locally here; they are not added to the committed snapshot.
      </p>
    </section>
  );
}