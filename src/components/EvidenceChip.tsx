import { evidenceChip, pct } from "@/lib/format";
import { confidenceFor } from "@/lib/insights/confidence";

export function EvidenceChip({
  count,
  sampleSize,
  showRate = true,
}: {
  count: number;
  sampleSize: number;
  showRate?: boolean;
}) {
  const rate = sampleSize > 0 ? count / sampleSize : 0;
  const label = showRate
    ? `${count} of ${sampleSize} drafts, ${pct(rate)}`
    : `${count} of ${sampleSize} drafts`;
  const confidence = confidenceFor(count, sampleSize);
  const confidenceLabel =
    confidence === "solid"
      ? "well-supported"
      : confidence === "low"
        ? "low confidence"
        : "limited evidence";
  const borderColor =
    confidence === "solid"
      ? "var(--ok)"
      : confidence === "low"
        ? "var(--warn)"
        : "var(--danger)";

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-sm border-l-4 bg-ink/5 px-2 py-1 pl-1.5 font-mono text-xs tracking-tight text-ink tabular-nums"
      style={{ borderLeftColor: borderColor }}
      data-confidence={confidence}
      aria-label={`${label}; ${confidenceLabel}`}
    >
      <span className="text-muted">{evidenceChip(count, sampleSize)}</span>
      {showRate ? (
        <span className="font-semibold text-accent-text">{pct(rate)}</span>
      ) : null}
    </span>
  );
}
