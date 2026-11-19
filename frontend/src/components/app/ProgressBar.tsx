'use client';

/** Delivered (green) and failed (red) share of a tour's stops. */
export function ProgressBar({
  total,
  delivered,
  failed,
}: {
  total: number;
  delivered: number;
  failed: number;
}) {
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  return (
    <div className="flex items-center gap-2">
      <div className="flex h-2 w-28 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="bg-success" style={{ width: `${pct(delivered)}%` }} />
        <div className="bg-destructive" style={{ width: `${pct(failed)}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        {delivered + failed}/{total}
      </span>
    </div>
  );
}
