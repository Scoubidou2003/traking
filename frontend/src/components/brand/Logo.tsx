import { brand } from '@/config/brand';
import { cn } from '@/lib/utils';

/**
 * HexaTrace mark: a hexagon (a parcel seen from above, and a cell of a network)
 * whose outline is drawn as a route ending in a located point. Original design;
 * deliberately unlike any carrier's logo.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn('h-8 w-8', className)}>
      <path d="M16 2.8 27.4 9.4v13.2L16 29.2 4.6 22.6V9.4z" fill="var(--primary)" />
      <path
        d="M10 20.5V12l6-3.4 6 3.4v5.2"
        fill="none"
        stroke="var(--brand-accent)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="22" cy="20.6" r="2.6" fill="var(--brand-accent)" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <LogoMark />
      {!compact && <span className="text-lg">{brand.name}</span>}
    </span>
  );
}
