export function ScoutSkeleton() {
  const bar = "rounded-sm bg-ink/10 motion-safe:animate-pulse";

  return (
    <div
      role="status"
      aria-label="Loading scouting insights"
      aria-busy="true"
      className="space-y-3 rounded-sm border border-[var(--line)] bg-white/80 p-4"
    >
      <span className="sr-only">Loading scouting insights…</span>
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-sm border border-[var(--line)] p-3">
          <div className={`${bar} h-3 w-1/3`} />
          <div className={`${bar} h-4 w-4/5`} />
          <div className={`${bar} h-3 w-1/2`} />
        </div>
        <div className="space-y-2 rounded-sm border border-[var(--line)] p-3">
          <div className={`${bar} h-3 w-2/5`} />
          <div className={`${bar} h-4 w-3/4`} />
          <div className={`${bar} h-3 w-2/3`} />
        </div>
      </div>
    </div>
  );
}