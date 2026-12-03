'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { MapPin, Navigation, Phone, Search } from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { Reveal } from '@/components/marketing/Motion';
import { MapView } from '@/components/map/MapView';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CountrySelect } from '@/components/app/CountrySelect';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { countryName } from '@/lib/logistics/countries';
import { navigationUrl } from '@/lib/logistics/format';
import { cn } from '@/lib/utils';

function PointsContent() {
  const t = useTranslations('app.points');
  const locale = useLocale();
  const params = useSearchParams();
  const [draft, setDraft] = useState(params.get('q') ?? '');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [countryCode, setCountry] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const points = useQuery({
    queryKey: ['public', 'points', q, countryCode],
    queryFn: () => logisticsApi.points({ q: q || undefined, country: countryCode || undefined }),
    placeholderData: keepPreviousData,
    meta: { silent: true },
  });
  const list = points.data ?? [];
  const markers = list
    .filter(p => p.latitude != null && p.longitude != null)
    .map(p => ({
      id: p.id,
      latitude: p.latitude!,
      longitude: p.longitude!,
      label: p.name,
      tone: (p.id === selected ? 'live' : 'stop') as 'live' | 'stop',
      details: (
        <div className="text-xs">
          <p className="font-semibold">{p.name}</p>
          <p>{[p.addressLine1, p.postalCode, p.city].filter(Boolean).join(', ')}</p>
          <p>{p.carrierName}</p>
        </div>
      ),
    }));

  return (
    <PublicLayout>
      <section className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto max-w-7xl px-4 py-10">
          <h1 className="ht-rise text-3xl font-semibold tracking-tight sm:text-4xl">
            {t('title')}
          </h1>
          <p className="ht-rise mt-2 text-muted-foreground" style={{ animationDelay: '80ms' }}>
            {t('subtitle')}
          </p>
          <form
            className="ht-fade-up mt-6 flex max-w-3xl flex-col gap-2 sm:flex-row"
            style={{ animationDelay: '160ms' }}
            onSubmit={e => {
              e.preventDefault();
              setQ(draft.trim());
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={draft}
                onChange={e => setDraft(e.target.value)}
                placeholder={t('placeholder')}
                aria-label={t('placeholder')}
                className="h-12 max-w-none pl-10"
              />
            </div>
            <CountrySelect
              aria-label={t('country')}
              value={countryCode}
              onChange={setCountry}
              allowAll
              allLabel={t('allCountries')}
              className="h-12 sm:w-56"
            />
            <Button type="submit" className="h-12">
              {t('search')}
            </Button>
          </form>
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-[400px_1fr]">
        <div className="order-2 space-y-3 lg:order-1 lg:max-h-[70vh] lg:overflow-y-auto lg:pr-2">
          <p className="text-sm text-muted-foreground">{t('count', { count: list.length })}</p>
          {points.isLoading &&
            [0, 1, 2].map(i => <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />)}
          {!points.isLoading && list.length === 0 && (
            <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
              {t('none')}
            </div>
          )}
          {list.map((p, i) => (
            <Reveal key={p.id} delay={Math.min(i, 6) * 50}>
              <div
                onMouseEnter={() => setSelected(p.id)}
                className={cn(
                  'ht-lift rounded-2xl border bg-card p-4',
                  selected === p.id && 'border-brand'
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 rounded-lg bg-accent p-2 text-accent-foreground">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {[p.addressLine1, p.postalCode, p.city].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.carrierName} · {countryName(p.countryCode, locale)}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex gap-3 text-sm font-medium">
                  <a
                    href={navigationUrl({ ...p, addressLine1: p.addressLine1 ?? '' })}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-brand"
                  >
                    <Navigation className="h-4 w-4" /> {t('directions')}
                  </a>
                  {p.phone && (
                    <a
                      href={`tel:${p.phone}`}
                      className="inline-flex items-center gap-1 text-brand"
                    >
                      <Phone className="h-4 w-4" /> {p.phone}
                    </a>
                  )}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
        <div className="order-1 lg:order-2">
          <MapView
            markers={markers}
            className="h-[50vh] lg:sticky lg:top-24 lg:h-[70vh]"
            emptyMessage={t('noMap')}
          />
        </div>
      </div>
    </PublicLayout>
  );
}

export default function PointsPage() {
  return (
    <Suspense>
      <PointsContent />
    </Suspense>
  );
}
