"use client";

import { useEffect, useState } from "react";
import { championName } from "@/lib/data/champions";
import { ddragonCdnPortraitUrl, ddragonPortraitUrl } from "@/lib/data/ddragon";

const ROLE_TONE: Record<string, string> = {
  top: "bg-[#31445c]",
  jungle: "bg-[#274c40]",
  mid: "bg-[#314066]",
  bot: "bg-[#5a3c32]",
  support: "bg-[#433c5c]",
};

const failedSources = new Set<string>();

/** Square portrait from the local Data Dragon cache, with a CDN retry and an initials fallback. */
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
  const localSrc = ddragonPortraitUrl(championId);
  const cdnSrc = ddragonCdnPortraitUrl(championId);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    setFailedSrc(null);
  }, [championId]);
  const preferred = localSrc && !failedSources.has(localSrc) ? localSrc : cdnSrc;
  const src = preferred && failedSrc !== preferred && !failedSources.has(preferred) ? preferred : null;

  if (!src) {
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
    // Local Data Dragon squares keep dimensions stable; the CDN is only a fallback.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt={name}
      width={size === "sm" ? 24 : 32}
      height={size === "sm" ? 24 : 32}
      loading={size === "sm" ? "lazy" : "eager"}
      decoding="async"
      className={`inline-block shrink-0 rounded-sm object-cover ${box}`}
      onError={() => {
        failedSources.add(src);
        if (src === localSrc && cdnSrc && !failedSources.has(cdnSrc)) {
          setFailedSrc(src);
          return;
        }
        setFailedSrc(src);
      }}
    />
  );
}
