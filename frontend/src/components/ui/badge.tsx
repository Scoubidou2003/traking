import { cn } from '@/lib/utils';
import type { Tone } from '@/lib/logistics/format';

const TONES: Record<Tone, string> = {
  neutral: 'bg-secondary text-secondary-foreground ring-border',
  info: 'bg-info/10 text-info ring-info/25',
  progress: 'bg-accent text-accent-foreground ring-brand/30',
  success: 'bg-success/10 text-success ring-success/25',
  warning: 'bg-warning/10 text-warning ring-warning/30',
  danger: 'bg-destructive/10 text-destructive ring-destructive/25',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
  dot = false,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        TONES[tone],
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
