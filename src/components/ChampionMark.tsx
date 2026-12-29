"use client";

import { useState } from "react";
import { championName } from "@/lib/data/champions";
import { ddragonPortraitUrl } from "@/lib/data/ddragon";

const ROLE_TONE: Record<string, string> = {
  top: "bg-[#31445c]",
  jungle: "bg-[#274c40]",
  mid: "bg-[#314066]",
  bot: "bg-[#5a3c32]",
  support: "bg-[#433c5c]",
};

/** Square portrait from Data Dragon, with a stable initials fallback. */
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
  const src = ddragonPortraitUrl(championId);
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-sm font-semibold text-ink ${box} ${ROLE_TONE[role ?? ""] ?? "bg-surface-sunken"}`}
      >
        {initials}
      </span>
    );
  }

  return (
    // Data Dragon portraits are remote static assets; width and height prevent layout shift.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size === "sm" ? 24 : 32}
      height={size === "sm" ? 24 : 32}
      loading="lazy"
      decoding="async"
      className={`inline-block shrink-0 rounded-sm object-cover ${box}`}
      onError={() => setFailed(true)}
    />
  );
}
