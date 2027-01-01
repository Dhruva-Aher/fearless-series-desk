export function ReadinessNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p data-testid="readiness-note" role="status" className="border border-line-strong bg-surface-raised px-3 py-2 text-sm font-semibold text-ink">
      {text}
    </p>
  );
}
