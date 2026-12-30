"use client";

import { gameBans } from "@/lib/fearless/bans";
import { useEffect, useState } from "react";
import { championDisplayNames, championName, resolveChampionId } from "@/lib/data/champions";
import { C9_POOL } from "@/lib/data/c9-pool";
import { championAvailability } from "@/lib/fearless/availability";
import { spentForGame } from "@/lib/fearless/locks";
import { remainingObservedOptions, sharedObservedChampions, type PlayerIntelligence, type PlayerProfile } from "@/lib/insights/players";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
import { RoleMatrix } from "./RoleMatrix";

const PROFILE_KEY = "fearless-series-desk:coach-profiles:v1";

interface CoachProfile {
  id: string;
  label: string;
  role: CompetitiveRole;
  champions: string;
}

function loadProfiles(): CoachProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Partial<CoachProfile>;
      if (typeof row.id !== "string" || typeof row.label !== "string" || typeof row.champions !== "string") return [];
      if (row.role !== "top" && row.role !== "jungle" && row.role !== "mid" && row.role !== "bot" && row.role !== "support") return [];
      return [{ id: row.id, label: row.label, role: row.role, champions: row.champions }];
    });
  } catch {
    return [];
  }
}

const ROLE_LABEL: Record<CompetitiveRole, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot / ADC",
  support: "Support",
};

function SharedFlex({
  spent,
  statusOf,
}: {
  spent: Set<string>;
  statusOf: (championId: string) => ReturnType<typeof championAvailability> | null;
}) {
  const owners = new Map<string, string[]>();
  for (const entry of C9_POOL) {
    for (const championId of Object.keys(entry.champions)) {
      owners.set(championId, [...(owners.get(championId) ?? []), ROLE_LABEL[entry.role]]);
    }
  }
  const shared = [...owners.entries()].filter(([, roles]) => roles.length > 1);
  return (
    <div className="mt-3">
      <p className="eyebrow">Shared illustrative champions</p>
      <p className="mt-1 text-xs text-muted">
        A champion tagged for more than one role can fill only one slot. Spending it removes that flex from every listed role.
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {shared.map(([championId, roles]) => {
          const open = statusOf(championId)?.availableNow ?? !spent.has(championId);
          return (
            <li key={championId} className={`border px-2 py-1 text-xs ${open ? "border-line text-ink" : "border-line text-faint line-through"}`}>
              {championName(championId)} · {roles.join(" / ")} · {open ? "still available" : "unavailable"}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function roleSourceLabel(profile: PlayerProfile): string {
  if (profile.roleSource === "box-score") return "full-game stat hint";
  if (profile.roleSource === "champion-inferred") return "curated champion-role inference";
  return "role unknown";
}

function PlayerCard({ profile, state }: { profile: PlayerProfile; state?: SeriesState }) {
  const spent = new Set(state ? spentForGame(state, state.activeGameIndex) : []);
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
                    {state ? ` · ${championAvailability(state, champion.championId).label}` : spent.has(champion.championId) ? " · spent earlier" : " · still listed"}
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

function ProductionPlayers({
  opponentName,
  state,
}: {
  opponentName: string;
  state?: SeriesState;
}) {
  const [profiles, setProfiles] = useState<CoachProfile[]>([]);
  const [label, setLabel] = useState("");
  const [role, setRole] = useState<CompetitiveRole>("top");
  const [champions, setChampions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  useEffect(() => {
    setProfiles(loadProfiles());
  }, []);

  const spent = new Set(state ? spentForGame(state, state.activeGameIndex) : []);
  const statusOf = (championId: string) => (state ? championAvailability(state, championId) : null);

  function save(next: CoachProfile[]) {
    setProfiles(next);
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  }

  return (
    <section className="space-y-3" aria-labelledby="player-scout-heading">
      <header className="border-b border-line pb-3">
        <p className="eyebrow">Public coaching sandbox · hypothetical identities</p>
        <h2 id="player-scout-heading" className="mt-1 text-xl font-semibold text-ink">Role and player planning</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Official GRID player rows stay on the authorized local machine. The identities below are fictional role labels, not professional players. Illustrative tags and coach-entered profiles are planning assumptions. A missing champion is not proof that a player cannot play it.
        </p>
      </header>

      <div className="border border-line bg-surface-raised p-3">
        <p className="eyebrow">Hypothetical C9 role identities</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {C9_POOL.map((entry) => {
            const ids = Object.keys(entry.champions);
            const open = ids.filter((id) => statusOf(id)?.availableNow ?? !spent.has(id));
            return (
              <li key={entry.role} className="border border-line bg-surface px-2.5 py-2">
                <p className="text-sm font-semibold text-ink">C9 {ROLE_LABEL[entry.role]}</p>
                <p className="text-xs text-faint">Hypothetical · not a roster</p>
                <p className="mt-1 text-xs tabular-nums text-muted">{open.length}/{ids.length} tagged champions still available</p>
              </li>
            );
          })}
        </ul>
        <SharedFlex spent={spent} statusOf={statusOf} />
      </div>

      <div className="rounded-md border border-line bg-surface-raised p-3">
        <p className="eyebrow">Illustrative C9 role tags · not roster data</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {C9_POOL.map((entry) => (
            <li key={entry.role} className="text-xs">
              <span className="font-semibold text-ink">{ROLE_LABEL[entry.role]}</span>
              <span className="mt-1 flex flex-wrap gap-1">
                {Object.keys(entry.champions).map((id) => {
                  const availability = statusOf(id);
                  const open = availability?.availableNow ?? !spent.has(id);
                  return (
                    <span key={id} className={`rounded-sm border px-1.5 py-0.5 ${open ? "border-line text-ink" : "border-line text-faint line-through"}`}>
                      {championName(id)} · {availability?.label ?? (spent.has(id) ? "Spent earlier" : "Available now")}
                    </span>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-surface-raised p-3">
        <p className="eyebrow">Role by champion · illustrative tags</p>
        <table className="mt-2 w-full min-w-[28rem] border-collapse text-xs">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-faint">Role</th>
              <th className="px-2 py-1 text-left text-faint">Available now</th>
              <th className="px-2 py-1 text-left text-faint">Unavailable this game</th>
              <th className="px-2 py-1 text-left text-faint">Spent earlier</th>
            </tr>
          </thead>
          <tbody>
            {C9_POOL.map((entry) => {
              const ids = Object.keys(entry.champions);
              const open = ids.filter((id) => statusOf(id)?.availableNow ?? !spent.has(id));
              const current = ids.filter((id) => {
                const status = statusOf(id)?.status;
                return status === "banned-this-game" || status === "selected-by-c9" || status === "selected-by-opponent";
              });
              const gone = ids.filter((id) => statusOf(id)?.status === "spent-earlier" || (!state && spent.has(id)));
              return (
                <tr key={entry.role} className="border-t border-line">
                  <th className="px-2 py-1 text-left font-semibold text-ink">{ROLE_LABEL[entry.role]}</th>
                  <td className="px-2 py-1 text-ink">{open.map(championName).join(", ") || "None tagged"}</td>
                  <td className="px-2 py-1 text-muted">{current.map((id) => `${championName(id)} (${statusOf(id)?.label ?? "Unavailable this game"})`).join(", ") || "—"}</td>
                  <td className="px-2 py-1 text-faint">{gone.map(championName).join(", ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-faint">A champion missing from this illustrative list is not evidence that a player cannot play it.</p>
        {(() => {
          const pressure = C9_POOL.map((entry) => {
            const tagged = Object.keys(entry.champions).length;
            const remaining = Object.keys(entry.champions).filter((id) => statusOf(id)?.availableNow ?? !spent.has(id)).length;
            return { role: entry.role, remaining, tagged, lost: tagged - remaining };
          });
          const reduced = pressure.filter((entry) => entry.lost > 0).sort((left, right) => right.lost - left.lost || left.role.localeCompare(right.role));
          return (
            <p className="mt-2 text-xs text-ink">
              {reduced.length === 0
                ? "No illustrative role has lost a tagged champion in this series state."
                : `Roles with fewer tagged champions than their starting list: ${reduced.map((entry) => `${ROLE_LABEL[entry.role]} ${entry.remaining}/${entry.tagged}`).join(", ")}.`}
              {" "}This uses the illustrative tags, not a roster.
            </p>
          );
        })()}
      </div>

      <div className="rounded-md border border-line bg-surface-raised p-3">
        <p className="eyebrow">Coach-configured profiles · stored in this browser</p>
        <p className="mt-1 text-xs text-faint">These are assumptions you enter. They are not {opponentName} or Cloud9 roster records.</p>
        <form
          className="mt-2 grid gap-2 sm:grid-cols-[1fr_7rem_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            if (!label.trim()) return;
            const duplicate = profiles.some((profile) => profile.id !== editingId && profile.label.toLowerCase() === label.trim().toLowerCase());
            if (duplicate) {
              setProfileError("A profile with that label already exists.");
              return;
            }
            const listed = champions.split(",").map((name) => name.trim()).filter(Boolean);
            if (listed.length === 0 || listed.every((name) => !resolveChampionId(name))) {
              setProfileError("Enter at least one recognized champion.");
              return;
            }
            const nextProfile = { id: editingId ?? `${Date.now()}`, label: label.trim(), role, champions };
            save(editingId ? profiles.map((profile) => profile.id === editingId ? nextProfile : profile) : [...profiles, nextProfile]);
            setLabel("");
            setChampions("");
            setEditingId(null);
            setProfileError(null);
          }}
        >
          <input aria-label="Profile label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Profile label" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm" />
          <select aria-label="Profile role" value={role} onChange={(event) => setRole(event.target.value as CompetitiveRole)} className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm">
            {(Object.keys(ROLE_LABEL) as CompetitiveRole[]).map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
          </select>
          <input aria-label="Profile champions" list="coach-champion-options" value={champions} onChange={(event) => setChampions(event.target.value)} placeholder="Champions, comma separated" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm" />
          <datalist id="coach-champion-options">
            {Object.values(championDisplayNames()).map((name) => <option key={name} value={name} />)}
          </datalist>
          <button type="submit" className="rounded-sm bg-cyan px-3 py-1.5 text-sm font-semibold text-paper">{editingId ? "Save profile" : "Add profile"}</button>
        </form>
        {profileError ? <p className="mt-1 text-xs text-warn">{profileError}</p> : null}
        {profiles.length > 0 ? (
          <p className="mt-2 text-xs text-ink">
            {(() => {
              const rows = profiles.map((profile) => {
                const ids = profile.champions.split(",").map((name) => resolveChampionId(name.trim())).filter((id): id is string => Boolean(id));
                const open = ids.filter((id) => statusOf(id)?.availableNow ?? false);
                return { label: profile.label, open: open.length, listed: ids.length };
              });
              const tight = [...rows].sort((a, b) => a.open - b.open)[0];
              const shared = new Map<string, string[]>();
              for (const profile of profiles) {
                for (const name of profile.champions.split(",")) {
                  const id = resolveChampionId(name.trim());
                  if (!id) continue;
                  shared.set(id, [...(shared.get(id) ?? []), profile.label]);
                }
              }
              const sharedLine = [...shared.entries()].filter(([, owners]) => owners.length > 1).slice(0, 3).map(([id, owners]) => `${championName(id)} (${owners.join(", ")})`).join("; ");
              return `${tight ? `${tight.label} has ${tight.open} legal champion${tight.open === 1 ? "" : "s"} remaining.` : ""}${sharedLine ? ` Shared across profiles: ${sharedLine}.` : ""}`;
            })()}
          </p>
        ) : null}
        {profiles.length === 0 ? <p className="mt-2 text-xs text-muted">No coach profiles yet.</p> : (
          <ul className="mt-2 space-y-2">
            {profiles.map((profile) => {
              const names = profile.champions.split(",").map((name) => name.trim()).filter(Boolean);
              const resolved = names.map((name) => ({ name, id: resolveChampionId(name) }));
              const unknown = resolved.filter((entry) => !entry.id).map((entry) => entry.name);
              const open = resolved.filter((entry) => entry.id && (statusOf(entry.id)?.availableNow ?? false)).map((entry) => entry.name);
              return (
                <li key={profile.id} className="border-t border-line pt-2 text-xs">
                  <p className="font-semibold text-ink">{profile.label} · {ROLE_LABEL[profile.role]} · coach-configured</p>
                  <p className="text-muted">Listed: {names.join(", ") || "none"}. Available now: {open.join(", ") || "none of the listed champions"}.</p>
                  {unknown.length > 0 ? <p className="text-warn">Unknown champion {unknown.join(", ")}. These entries are not treated as available.</p> : null}
                  <button type="button" className="mt-1 mr-3 text-cyan-ink" onClick={() => { setEditingId(profile.id); setLabel(profile.label); setRole(profile.role); setChampions(profile.champions); }}>Edit {profile.label}</button>
                  <button type="button" className="mt-1 text-cyan-ink" onClick={() => save(profiles.filter((item) => item.id !== profile.id))}>Remove {profile.label}</button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export function PlayerScoutPanel({
  intelligence,
  patch,
  opponentName,
  state,
}: {
  intelligence?: PlayerIntelligence;
  patch: string | "all";
  opponentName: string;
  state?: SeriesState;
}) {
  if (!intelligence) {
    return <ProductionPlayers opponentName={opponentName} state={state} />;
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

      {(() => {
        const unavailable = state
          ? [
              ...spentForGame(state, state.activeGameIndex),
              ...state.games.filter((game) => game.gameIndex === state.activeGameIndex).flatMap(gameBans),
            ]
          : [];
        const remaining = remainingObservedOptions(opponentPlayers, unavailable);
        const shared = sharedObservedChampions(opponentPlayers);
        const tightest = remaining[0];
        return (
          <div className="rounded-md border border-line bg-surface-raised px-3 py-3">
            <p className="eyebrow">Observed options after the current draft</p>
            <p className="mt-1 text-xs text-muted">
              Counts use champions this player has already picked in the local sample. A champion they have never picked is not treated as impossible.
            </p>
            {tightest ? (
              <p className="mt-2 text-xs text-ink">
                Fewest remaining observed champions: {tightest.name}
                {tightest.role ? ` · ${ROLE_LABEL[tightest.role]}` : ""} · {tightest.remainingChampionIds.length} of {tightest.observedChampionIds.length} observed picks still available.
              </p>
            ) : (
              <p className="mt-2 text-xs text-faint">No current-roster player rows in this scope.</p>
            )}
            {shared.length > 0 ? (
              <p className="mt-1 text-xs text-muted">
                Shared observed champions: {shared.slice(0, 4).map((entry) => `${championName(entry.championId)} (${entry.playerNames.join(", ")})`).join("; ")}.
              </p>
            ) : (
              <p className="mt-1 text-xs text-faint">No observed champion is shared by two current-roster players in this scope.</p>
            )}
          </div>
        );
      })()}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-md border border-line bg-surface-raised px-3 py-3" aria-label={`${opponentName} player profiles`}>
          <header className="mb-1 border-b border-line pb-2">
            <p className="eyebrow text-team-opponent">Opponent roster · selected matchup</p>
            <p className="mt-1 text-xs text-faint">{scope?.opponentGameRows ?? 0} player-game rows · source scope is {patch === "all" ? "all tracked patches" : `patch ${patch}`}</p>
          </header>
          {opponentPlayers.length === 0 ? (
            <p className="py-3 text-sm text-muted">No joined player rows are available for this opponent and scope.</p>
          ) : opponentPlayers.map((profile) => <PlayerCard key={profile.name} profile={profile} state={state} />)}
        </section>
        <section className="rounded-md border border-line bg-surface-raised px-3 py-3" aria-label="Cloud9 player profiles">
          <header className="mb-1 border-b border-line pb-2">
            <p className="eyebrow text-team-c9">C9 roster · tracked matchups</p>
            <p className="mt-1 text-xs text-faint">{scope?.c9GameRows ?? 0} player-game rows · tracked opponents only</p>
          </header>
          {c9Players.length === 0 ? (
            <p className="py-3 text-sm text-muted">No joined C9 player rows are available for this scope.</p>
          ) : c9Players.map((profile) => <PlayerCard key={profile.name} profile={profile} state={state} />)}
        </section>
      </div>
      <p className="text-xs leading-relaxed text-faint">
        Replacement rows are descriptive associations. The starter does not provide complete player-role labels or enough context to claim a ban caused a later pick. GRID data and derived player profiles are only used locally here; they are not added to the committed snapshot.
      </p>
    </section>
  );
}