import { championName } from "@/lib/data/champions";
import type { CompetitiveRole } from "@/lib/types";
import type { PlayerProfile } from "@/lib/insights/players";

const ROLES: readonly CompetitiveRole[] = ["top", "jungle", "mid", "bot", "support"];
const ROLE_LABEL: Record<CompetitiveRole, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot / ADC",
  support: "Support",
};

function roleOptions(profiles: PlayerProfile[], role: CompetitiveRole) {
  const counts = new Map<string, { games: number; series: number }>();
  for (const profile of profiles) {
    if (profile.currentRoster !== true) continue;
    for (const champion of profile.champions) {
      const evidence = champion.roleEvidence.find((entry) => entry.role === role);
      if (!evidence) continue;
      const current = counts.get(champion.championId) ?? { games: 0, series: 0 };
      current.games += evidence.games;
      current.series += evidence.seriesCount;
      counts.set(champion.championId, current);
    }
  }
  return Array.from(counts, ([championId, value]) => ({ championId, ...value }))
    .sort((a, b) => b.games - a.games || a.championId.localeCompare(b.championId));
}

function RoleTeamCell({
  profiles,
  role,
  label,
}: {
  profiles: PlayerProfile[];
  role: CompetitiveRole;
  label: string;
}) {
  const options = roleOptions(profiles, role);
  return (
    <div className="min-w-0 border-t border-line px-3 py-3 first:border-t-0">
      <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-faint">{label}</p>
      {options.length === 0 ? (
        <p className="text-xs text-faint">No current-roster role assignments in this sample.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {options.map((entry) => (
            <li
              key={entry.championId}
              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-2 py-1 text-xs"
              title={`${entry.games} player-game role assignments across ${entry.series} contributing series`}
            >
              <span className="font-medium text-ink">{championName(entry.championId)}</span>
              <span className="tabular-nums text-faint">{entry.games}g</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RoleMatrix({
  c9Players,
  opponentPlayers,
  opponentName,
}: {
  c9Players: PlayerProfile[];
  opponentPlayers: PlayerProfile[];
  opponentName: string;
}) {
  return (
    <section aria-labelledby="role-matrix-heading" className="overflow-hidden rounded-md border border-line bg-surface-raised">
      <header className="flex items-end justify-between gap-3 border-b border-line px-3 py-3">
        <div>
          <p className="eyebrow">Observed lineup coverage</p>
          <h3 id="role-matrix-heading" className="mt-1 text-sm font-semibold text-ink">Player · role · champion</h3>
        </div>
        <span className="text-[0.68rem] text-faint">Counts are game rows</span>
      </header>
      <div className="grid md:grid-cols-2">
        <div className="min-w-0 border-b border-line md:border-b-0 md:border-r">
          <h4 className="px-3 pt-3 text-xs font-semibold uppercase tracking-wider text-team-c9">Cloud9 · local history</h4>
          {ROLES.map((role) => <RoleTeamCell key={`c9-${role}`} profiles={c9Players} role={role} label={ROLE_LABEL[role]} />)}
        </div>
        <div className="min-w-0">
          <h4 className="px-3 pt-3 text-xs font-semibold uppercase tracking-wider text-team-opponent">{opponentName} · matchup history</h4>
          {ROLES.map((role) => <RoleTeamCell key={`opp-${role}`} profiles={opponentPlayers} role={role} label={ROLE_LABEL[role]} />)}
        </div>
      </div>
      <p className="border-t border-line px-3 py-2 text-xs leading-relaxed text-faint">
        GRID supplies player/champion rows, not role labels. Jungle/support hints use full-game stats; lane hints use curated champion-role tags and remain inferred. A champion in two rows is still one Fearless resource in the scenario calculation.
      </p>
    </section>
  );
}