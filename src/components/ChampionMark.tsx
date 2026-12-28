import { championName } from "@/lib/data/champions";

const ROLE_TONE: Record<string, string> = {
  top: "bg-[#3d4f66]",
  jungle: "bg-[#2f5d4a]",
  mid: "bg-[#3d4a72]",
  bot: "bg-[#6a4638]",
  support: "bg-[#4d4468]",
};

/** Text mark. Riot portrait files are not bundled: app use of champion art is not cleared here. */
export function ChampionMark({
  championId,
  role,
  size = "md",
}: {
  championId: string;
  role?: string;
  size?: "sm" | "md";
}) {
  const name = championName(championId);
  const initials = name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  const box = size === "sm" ? "h-6 w-6 text-[0.6rem]" : "h-8 w-8 text-xs";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-sm font-semibold text-ink ${box} ${ROLE_TONE[role ?? ""] ?? "bg-surface-sunken"}`}
    >
      {initials}
    </span>
  );
}
