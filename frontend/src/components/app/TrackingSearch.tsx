'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function TrackingSearch({
  initial = '',
  size = 'lg',
}: {
  initial?: string;
  size?: 'lg' | 'md';
}) {
  const t = useTranslations('app.public');
  const router = useRouter();
  const [value, setValue] = useState(initial);
  return (
    <form
      role="search"
      className="flex w-full flex-col gap-2 sm:flex-row"
      onSubmit={e => {
        e.preventDefault();
        const n = value.trim().toUpperCase().replace(/\s+/g, '');
        if (n) router.push(`/track/${encodeURIComponent(n)}`);
      }}
    >
      <label htmlFor="tracking-number" className="sr-only">
        {t('trackingNumber')}
      </label>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input
          id="tracking-number"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={t('trackingPlaceholder')}
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          className={cn(
            'font-code w-full rounded-md border border-input bg-card pl-10 pr-3 uppercase shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
            size === 'lg' ? 'h-12 text-base' : 'h-10 text-sm'
          )}
        />
      </div>
      <Button type="submit" className={size === 'lg' ? 'h-12 px-6' : 'h-10'}>
        {t('trackButton')} <ArrowRight />
      </Button>
    </form>
  );
}
