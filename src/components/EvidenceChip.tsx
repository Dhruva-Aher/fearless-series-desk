import { evidenceChip, pct } from "@/lib/format";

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

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-sm bg-ink/5 px-2 py-1 font-mono text-xs tracking-tight text-ink tabular-nums"
      aria-label={label}
    >
      <span className="text-muted">{evidenceChip(count, sampleSize)}</span>
      {showRate ? (
        <span className="font-semibold text-accent-text">{pct(rate)}</span>
      ) : null}
    </span>
  );
}
